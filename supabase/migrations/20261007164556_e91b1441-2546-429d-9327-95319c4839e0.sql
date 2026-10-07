ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS banner_url text, ADD COLUMN IF NOT EXISTS banner_color text,
  ADD COLUMN IF NOT EXISTS accent_color text, ADD COLUMN IF NOT EXISTS pronouns text,
  ADD COLUMN IF NOT EXISTS profile_effect text, ADD COLUMN IF NOT EXISTS avatar_decoration text,
  ADD COLUMN IF NOT EXISTS nameplate text;
GRANT SELECT (banner_url, banner_color, accent_color, pronouns, profile_effect, avatar_decoration, nameplate) ON public.users TO authenticated;
GRANT UPDATE (banner_url, banner_color, accent_color, pronouns, profile_effect, avatar_decoration, nameplate) ON public.users TO authenticated;

CREATE TABLE public.user_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (blocker_id, blocked_id)
);
GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;
GRANT ALL ON public.user_blocks TO service_role;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "blocks own read" ON public.user_blocks FOR SELECT TO authenticated USING (blocker_id = auth.uid());
CREATE POLICY "blocks own add" ON public.user_blocks FOR INSERT TO authenticated WITH CHECK (blocker_id = auth.uid() AND blocked_id <> auth.uid());
CREATE POLICY "blocks own remove" ON public.user_blocks FOR DELETE TO authenticated USING (blocker_id = auth.uid());

CREATE TABLE public.user_mutes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, target_type, target_id)
);
GRANT SELECT, INSERT, DELETE ON public.user_mutes TO authenticated;
GRANT ALL ON public.user_mutes TO service_role;
ALTER TABLE public.user_mutes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mutes own read" ON public.user_mutes FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "mutes own add" ON public.user_mutes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND target_type IN ('user','conv','channel'));
CREATE POLICY "mutes own remove" ON public.user_mutes FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.is_blocked_between(_a uuid, _b uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM user_blocks WHERE (blocker_id=_a AND blocked_id=_b) OR (blocker_id=_b AND blocked_id=_a))
$$;
REVOKE EXECUTE ON FUNCTION public.is_blocked_between(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_blocked_between(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.dm_blocked(_cid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(
    SELECT 1 FROM conversations c JOIN conversation_participants p ON p.conversation_id=c.id AND p.user_id<>auth.uid()
    WHERE c.id=_cid AND c.type='direct' AND public.is_blocked_between(auth.uid(), p.user_id))
$$;
REVOKE EXECUTE ON FUNCTION public.dm_blocked(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dm_blocked(uuid) TO authenticated;

DROP POLICY IF EXISTS "msg send" ON public.messages;
CREATE POLICY "msg send" ON public.messages FOR INSERT TO authenticated WITH CHECK (
  sender_id = auth.uid() AND (
    (conversation_id IS NOT NULL AND is_conv_member(conversation_id) AND NOT dm_blocked(conversation_id))
    OR (channel_id IS NOT NULL AND can_access_channel(channel_id))));

CREATE OR REPLACE FUNCTION public.start_direct(_other uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE cid uuid; BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _other = auth.uid() THEN RAISE EXCEPTION 'Cannot message yourself'; END IF;
  PERFORM public.ensure_my_profile();
  IF NOT EXISTS(SELECT 1 FROM users WHERE id=_other) THEN RAISE EXCEPTION 'That person does not exist'; END IF;
  IF public.is_blocked_between(auth.uid(), _other) THEN RAISE EXCEPTION 'You can''t message this person'; END IF;
  SELECT c.id INTO cid FROM conversations c
    JOIN conversation_participants a ON a.conversation_id=c.id AND a.user_id=auth.uid()
    JOIN conversation_participants b ON b.conversation_id=c.id AND b.user_id=_other
    WHERE c.type='direct' LIMIT 1;
  IF cid IS NOT NULL THEN UPDATE conversation_participants SET status='accepted' WHERE conversation_id=cid; RETURN cid; END IF;
  INSERT INTO conversations(type) VALUES ('direct') RETURNING id INTO cid;
  INSERT INTO conversation_participants(conversation_id,user_id,status) VALUES (cid,auth.uid(),'accepted'),(cid,_other,'accepted');
  RETURN cid; END $function$;

CREATE OR REPLACE FUNCTION public.create_group(_name text, _members uuid[])
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE cid uuid; BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  PERFORM public.ensure_my_profile();
  IF COALESCE(array_length(array_remove(_members, auth.uid()),1),0) = 0 THEN RAISE EXCEPTION 'Pick at least one other person'; END IF;
  INSERT INTO conversations(type,name) VALUES ('group',_name) RETURNING id INTO cid;
  INSERT INTO conversation_participants(conversation_id,user_id,status)
    SELECT cid, u, 'accepted' FROM (SELECT DISTINCT unnest(array_remove(_members, auth.uid()) || auth.uid()) u) x
    WHERE EXISTS(SELECT 1 FROM users WHERE id=x.u);
  RETURN cid; END $function$;

CREATE OR REPLACE FUNCTION public.my_unread_counts()
 RETURNS TABLE(target_type text, target_id uuid, unread_count bigint)
 LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  SELECT 'conv'::text, m.conversation_id, count(*)
  FROM public.messages m
  JOIN public.conversation_participants cp ON cp.conversation_id = m.conversation_id AND cp.user_id = auth.uid()
  WHERE m.sender_id <> auth.uid() AND m.created_at >= cp.joined_at
    AND NOT EXISTS (SELECT 1 FROM public.message_receipts r WHERE r.message_id = m.id AND r.user_id = auth.uid())
    AND NOT EXISTS (SELECT 1 FROM public.user_mutes u WHERE u.user_id = auth.uid() AND ((u.target_type='conv' AND u.target_id=m.conversation_id) OR (u.target_type='user' AND u.target_id=m.sender_id)))
    AND NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.blocker_id = auth.uid() AND b.blocked_id = m.sender_id)
  GROUP BY m.conversation_id
  UNION ALL
  SELECT 'channel'::text, m.channel_id, count(*)
  FROM public.messages m
  JOIN public.channels c ON c.id = m.channel_id
  JOIN public.server_members sm ON sm.server_id = c.server_id AND sm.user_id = auth.uid()
  WHERE m.sender_id <> auth.uid() AND m.created_at >= sm.joined_at
    AND NOT EXISTS (SELECT 1 FROM public.message_receipts r WHERE r.message_id = m.id AND r.user_id = auth.uid())
    AND NOT EXISTS (SELECT 1 FROM public.user_mutes u WHERE u.user_id = auth.uid() AND ((u.target_type='channel' AND u.target_id=m.channel_id) OR (u.target_type='user' AND u.target_id=m.sender_id)))
    AND NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.blocker_id = auth.uid() AND b.blocked_id = m.sender_id)
  GROUP BY m.channel_id
$function$;