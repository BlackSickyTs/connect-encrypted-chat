
CREATE TABLE public.channel_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id uuid NOT NULL REFERENCES public.servers(id) ON DELETE CASCADE,
  name text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.channel_categories TO authenticated;
GRANT ALL ON public.channel_categories TO service_role;
ALTER TABLE public.channel_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.channels ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES public.channel_categories(id) ON DELETE SET NULL;
ALTER TABLE public.channels ADD COLUMN IF NOT EXISTS topic text;

CREATE TABLE public.server_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id uuid NOT NULL REFERENCES public.servers(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text,
  position integer NOT NULL DEFAULT 0,
  permissions bigint NOT NULL DEFAULT 0,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX server_roles_one_default ON public.server_roles(server_id) WHERE is_default;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.server_roles TO authenticated;
GRANT ALL ON public.server_roles TO service_role;
ALTER TABLE public.server_roles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.member_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id uuid NOT NULL REFERENCES public.servers(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.server_roles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, role_id)
);
CREATE INDEX member_roles_lookup ON public.member_roles(server_id, user_id);
GRANT SELECT, INSERT, DELETE ON public.member_roles TO authenticated;
GRANT ALL ON public.member_roles TO service_role;
ALTER TABLE public.member_roles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.channel_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id uuid NOT NULL REFERENCES public.servers(id) ON DELETE CASCADE,
  channel_id uuid REFERENCES public.channels(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.channel_categories(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.server_roles(id) ON DELETE CASCADE,
  allow bigint NOT NULL DEFAULT 0,
  deny bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT override_one_target CHECK ((channel_id IS NULL) <> (category_id IS NULL))
);
CREATE UNIQUE INDEX channel_overrides_uniq ON public.channel_overrides(channel_id, category_id, role_id) NULLS NOT DISTINCT;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.channel_overrides TO authenticated;
GRANT ALL ON public.channel_overrides TO service_role;
ALTER TABLE public.channel_overrides ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER channel_overrides_updated_at BEFORE UPDATE ON public.channel_overrides FOR EACH ROW EXECUTE FUNCTION public.touch_message_receipt_updated_at();

-- Bits: VIEW 1, SEND 2, ATTACH 4, LINKS 8, MANAGE_MESSAGES 16, MANAGE_CHANNELS 32, MANAGE_ROLES 64, KICK 128, ADMIN 256, MANAGE_SERVER 512
CREATE OR REPLACE FUNCTION public.server_base_perms(_sid uuid, _uid uuid)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p bigint; lr text;
BEGIN
  IF EXISTS(SELECT 1 FROM servers WHERE id=_sid AND owner_id=_uid) THEN RETURN 1023; END IF;
  SELECT role INTO lr FROM server_members WHERE server_id=_sid AND user_id=_uid;
  IF lr IS NULL THEN RETURN 0; END IF;
  IF lr IN ('owner','admin') THEN RETURN 1023; END IF;
  SELECT COALESCE(bit_or(r.permissions),0) INTO p FROM server_roles r
   WHERE r.server_id=_sid AND (r.is_default OR EXISTS(SELECT 1 FROM member_roles mr WHERE mr.role_id=r.id AND mr.user_id=_uid));
  IF p & 256 <> 0 THEN RETURN 1023; END IF;
  RETURN p;
END $$;

CREATE OR REPLACE FUNCTION public.channel_perms_for(_chid uuid, _uid uuid)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE sid uuid; cat uuid; p bigint; ev uuid; a bigint; d bigint; tgt_ch uuid; tgt_cat uuid; i int;
BEGIN
  SELECT server_id, category_id INTO sid, cat FROM channels WHERE id=_chid;
  IF sid IS NULL THEN RETURN 0; END IF;
  p := server_base_perms(sid, _uid);
  IF p = 1023 OR p = 0 THEN RETURN p; END IF;
  SELECT id INTO ev FROM server_roles WHERE server_id=sid AND is_default;
  FOR i IN 1..2 LOOP
    IF i = 1 THEN IF cat IS NULL THEN CONTINUE; END IF; tgt_ch := NULL; tgt_cat := cat;
    ELSE tgt_ch := _chid; tgt_cat := NULL; END IF;
    SELECT COALESCE(bit_or(o.allow),0), COALESCE(bit_or(o.deny),0) INTO a, d FROM channel_overrides o
      WHERE o.role_id=ev AND o.channel_id IS NOT DISTINCT FROM tgt_ch AND o.category_id IS NOT DISTINCT FROM tgt_cat;
    p := (p & ~d) | a;
    SELECT COALESCE(bit_or(o.allow),0), COALESCE(bit_or(o.deny),0) INTO a, d FROM channel_overrides o
      JOIN member_roles mr ON mr.role_id=o.role_id AND mr.user_id=_uid
      WHERE o.channel_id IS NOT DISTINCT FROM tgt_ch AND o.category_id IS NOT DISTINCT FROM tgt_cat;
    p := (p & ~d) | a;
  END LOOP;
  RETURN p;
END $$;

CREATE OR REPLACE FUNCTION public.my_channel_perms(_chid uuid) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.channel_perms_for(_chid, auth.uid()) $$;
CREATE OR REPLACE FUNCTION public.has_server_perm(_sid uuid, _bit bigint) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT (public.server_base_perms(_sid, auth.uid()) & _bit) <> 0 $$;
CREATE OR REPLACE FUNCTION public.my_server_perms(_sid uuid) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.server_base_perms(_sid, auth.uid()) $$;

CREATE OR REPLACE FUNCTION public.can_access_channel(_chid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT (public.channel_perms_for(_chid, auth.uid()) & 1) <> 0 $$;

CREATE OR REPLACE FUNCTION public.channel_member_ids(_chid uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT array_agg(m.user_id) FROM channels c JOIN server_members m ON m.server_id=c.server_id
  WHERE c.id=_chid AND public.can_access_channel(_chid) AND (public.channel_perms_for(_chid, m.user_id) & 1) <> 0
$$;

CREATE OR REPLACE FUNCTION public.add_message_keys(_mid uuid, _keys jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE m record; k text; v text; allowed boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO m FROM messages WHERE id=_mid;
  IF m IS NULL THEN RETURN; END IF;
  IF NOT ((m.conversation_id IS NOT NULL AND is_conv_member(m.conversation_id)) OR (m.channel_id IS NOT NULL AND can_access_channel(m.channel_id))) THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF NOT (COALESCE(m.keys,'{}'::jsonb) ? auth.uid()::text) THEN RAISE EXCEPTION 'not allowed'; END IF;
  FOR k, v IN SELECT key, value FROM jsonb_each_text(_keys) LOOP
    IF COALESCE(m.keys,'{}'::jsonb) ? k THEN CONTINUE; END IF;
    IF position(auth.uid()::text || ':' in v) <> 1 AND m.sender_id <> auth.uid() THEN CONTINUE; END IF;
    IF m.conversation_id IS NOT NULL THEN
      allowed := EXISTS(SELECT 1 FROM conversation_participants WHERE conversation_id=m.conversation_id AND user_id::text=k);
    ELSE
      allowed := EXISTS(SELECT 1 FROM channels c JOIN server_members s ON s.server_id=c.server_id WHERE c.id=m.channel_id AND s.user_id::text=k)
        AND (channel_perms_for(m.channel_id, k::uuid) & 1) <> 0;
    END IF;
    IF allowed THEN UPDATE messages SET keys = COALESCE(keys,'{}'::jsonb) || jsonb_build_object(k, v) WHERE id=_mid; END IF;
  END LOOP;
END $function$;

-- Guard: only admins may create/assign roles carrying Administrator; default role can't be deleted
CREATE OR REPLACE FUNCTION public.guard_roles() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_default AND EXISTS(SELECT 1 FROM servers WHERE id=OLD.server_id) AND auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'The @everyone role cannot be deleted'; END IF;
    IF OLD.permissions & 256 <> 0 AND NOT has_server_perm(OLD.server_id, 256) THEN RAISE EXCEPTION 'Only administrators can change administrator roles'; END IF;
    RETURN OLD;
  END IF;
  IF auth.uid() IS NOT NULL AND (NEW.permissions & 256 <> 0 OR (TG_OP='UPDATE' AND OLD.permissions & 256 <> 0)) AND NOT has_server_perm(NEW.server_id, 256) THEN
    RAISE EXCEPTION 'Only administrators can change administrator roles'; END IF;
  IF TG_OP='UPDATE' AND NEW.is_default <> OLD.is_default THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER server_roles_guard BEFORE INSERT OR UPDATE OR DELETE ON public.server_roles FOR EACH ROW EXECUTE FUNCTION public.guard_roles();

CREATE OR REPLACE FUNCTION public.guard_member_roles() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; rid uuid;
BEGIN
  rid := CASE WHEN TG_OP='DELETE' THEN OLD.role_id ELSE NEW.role_id END;
  SELECT * INTO r FROM server_roles WHERE id=rid;
  IF r IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP='INSERT' THEN
    IF r.server_id <> NEW.server_id OR r.is_default THEN RAISE EXCEPTION 'invalid role'; END IF;
    IF NOT EXISTS(SELECT 1 FROM server_members WHERE server_id=NEW.server_id AND user_id=NEW.user_id) THEN RAISE EXCEPTION 'not a member'; END IF;
  END IF;
  IF auth.uid() IS NOT NULL AND r.permissions & 256 <> 0 AND NOT has_server_perm(r.server_id, 256) THEN RAISE EXCEPTION 'Only administrators can give administrator roles'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER member_roles_guard BEFORE INSERT OR DELETE ON public.member_roles FOR EACH ROW EXECUTE FUNCTION public.guard_member_roles();

-- Policies
CREATE POLICY "cat read" ON public.channel_categories FOR SELECT TO authenticated USING (is_server_member(server_id));
CREATE POLICY "cat insert" ON public.channel_categories FOR INSERT TO authenticated WITH CHECK (has_server_perm(server_id, 32));
CREATE POLICY "cat update" ON public.channel_categories FOR UPDATE TO authenticated USING (has_server_perm(server_id, 32)) WITH CHECK (has_server_perm(server_id, 32));
CREATE POLICY "cat delete" ON public.channel_categories FOR DELETE TO authenticated USING (has_server_perm(server_id, 32));

CREATE POLICY "roles read" ON public.server_roles FOR SELECT TO authenticated USING (is_server_member(server_id));
CREATE POLICY "roles insert" ON public.server_roles FOR INSERT TO authenticated WITH CHECK (has_server_perm(server_id, 64) AND NOT is_default);
CREATE POLICY "roles update" ON public.server_roles FOR UPDATE TO authenticated USING (has_server_perm(server_id, 64)) WITH CHECK (has_server_perm(server_id, 64));
CREATE POLICY "roles delete" ON public.server_roles FOR DELETE TO authenticated USING (has_server_perm(server_id, 64));

CREATE POLICY "mr read" ON public.member_roles FOR SELECT TO authenticated USING (is_server_member(server_id));
CREATE POLICY "mr insert" ON public.member_roles FOR INSERT TO authenticated WITH CHECK (has_server_perm(server_id, 64));
CREATE POLICY "mr delete" ON public.member_roles FOR DELETE TO authenticated USING (has_server_perm(server_id, 64));

CREATE POLICY "ov read" ON public.channel_overrides FOR SELECT TO authenticated USING (is_server_member(server_id));
CREATE POLICY "ov insert" ON public.channel_overrides FOR INSERT TO authenticated WITH CHECK (has_server_perm(server_id, 64) OR has_server_perm(server_id, 32));
CREATE POLICY "ov update" ON public.channel_overrides FOR UPDATE TO authenticated USING (has_server_perm(server_id, 64) OR has_server_perm(server_id, 32)) WITH CHECK (has_server_perm(server_id, 64) OR has_server_perm(server_id, 32));
CREATE POLICY "ov delete" ON public.channel_overrides FOR DELETE TO authenticated USING (has_server_perm(server_id, 64) OR has_server_perm(server_id, 32));

DROP POLICY IF EXISTS "ch read" ON public.channels;
DROP POLICY IF EXISTS "ch insert" ON public.channels;
DROP POLICY IF EXISTS "ch update" ON public.channels;
DROP POLICY IF EXISTS "ch delete" ON public.channels;
CREATE POLICY "ch read" ON public.channels FOR SELECT TO authenticated USING (is_server_member(server_id) AND (has_server_perm(server_id, 32) OR can_access_channel(id)));
CREATE POLICY "ch insert" ON public.channels FOR INSERT TO authenticated WITH CHECK (has_server_perm(server_id, 32));
CREATE POLICY "ch update" ON public.channels FOR UPDATE TO authenticated USING (has_server_perm(server_id, 32)) WITH CHECK (has_server_perm(server_id, 32));
CREATE POLICY "ch delete" ON public.channels FOR DELETE TO authenticated USING (has_server_perm(server_id, 32));

DROP POLICY IF EXISTS "msg send" ON public.messages;
CREATE POLICY "msg send" ON public.messages FOR INSERT TO authenticated WITH CHECK (
  sender_id = auth.uid() AND (
    (conversation_id IS NOT NULL AND is_conv_member(conversation_id) AND NOT dm_blocked(conversation_id))
    OR (channel_id IS NOT NULL AND (my_channel_perms(channel_id) & 3) = 3 AND (type = 'text' OR (my_channel_perms(channel_id) & 4) <> 0))
  ));
DROP POLICY IF EXISTS "msg delete own" ON public.messages;
CREATE POLICY "msg delete own" ON public.messages FOR DELETE TO authenticated USING (
  sender_id = auth.uid() OR (channel_id IS NOT NULL AND (my_channel_perms(channel_id) & 16) <> 0));

CREATE OR REPLACE FUNCTION public.check_announcement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.channel_id IS NOT NULL AND EXISTS(SELECT 1 FROM channels c WHERE c.id=NEW.channel_id AND c.type='announcement'
     AND NOT public.is_server_admin(c.server_id) AND NOT public.has_server_perm(c.server_id, 32)) THEN
    RAISE EXCEPTION 'Only admins can post in announcement channels'; END IF;
  RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION public.create_server(_name text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE sid uuid; cat uuid; BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  INSERT INTO servers(name,owner_id) VALUES (_name,auth.uid()) RETURNING id INTO sid;
  INSERT INTO server_members(server_id,user_id,role) VALUES (sid,auth.uid(),'owner');
  INSERT INTO server_roles(server_id,name,permissions,is_default,position) VALUES (sid,'@everyone',15,true,0);
  INSERT INTO channel_categories(server_id,name,position) VALUES (sid,'Text Channels',0) RETURNING id INTO cat;
  INSERT INTO channels(server_id,name,type,position,category_id) VALUES (sid,'announcements','announcement',0,cat),(sid,'general','text',1,cat);
  RETURN sid; END $$;

-- Backfill existing servers
INSERT INTO public.server_roles(server_id,name,permissions,is_default,position)
  SELECT s.id,'@everyone',15,true,0 FROM public.servers s WHERE NOT EXISTS(SELECT 1 FROM public.server_roles r WHERE r.server_id=s.id AND r.is_default);
INSERT INTO public.channel_categories(server_id,name,position)
  SELECT s.id,'Text Channels',0 FROM public.servers s WHERE NOT EXISTS(SELECT 1 FROM public.channel_categories c WHERE c.server_id=s.id);
UPDATE public.channels ch SET category_id = (SELECT c.id FROM public.channel_categories c WHERE c.server_id=ch.server_id ORDER BY position LIMIT 1) WHERE category_id IS NULL;

REVOKE EXECUTE ON FUNCTION public.server_base_perms(uuid,uuid), public.channel_perms_for(uuid,uuid), public.my_channel_perms(uuid), public.has_server_perm(uuid,bigint), public.my_server_perms(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_channel_perms(uuid), public.has_server_perm(uuid,bigint), public.my_server_perms(uuid), public.server_base_perms(uuid,uuid), public.channel_perms_for(uuid,uuid) TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.channel_categories, public.server_roles, public.member_roles, public.channel_overrides, public.channels;
