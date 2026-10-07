-- Robust profile creation
CREATE OR REPLACE FUNCTION public.ensure_user_row(_id uuid, _email text, _meta jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE base text; uname text; n int := 0;
BEGIN
  IF EXISTS(SELECT 1 FROM users WHERE id=_id) THEN RETURN; END IF;
  base := lower(regexp_replace(COALESCE(NULLIF(_meta->>'username',''), split_part(_email,'@',1)), '[^a-zA-Z0-9_.]', '', 'g'));
  IF base = '' THEN base := 'user'; END IF;
  uname := base;
  WHILE EXISTS(SELECT 1 FROM users WHERE username=uname) LOOP
    n := n + 1; uname := base || n::text;
  END LOOP;
  INSERT INTO users(id,email,username,display_name)
  VALUES (_id, _email, uname, COALESCE(NULLIF(_meta->>'display_name',''), NULLIF(_meta->>'displayName',''), uname))
  ON CONFLICT (id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.ensure_user_row(uuid,text,jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  BEGIN
    PERFORM public.ensure_user_row(new.id, new.email, COALESCE(new.raw_user_meta_data,'{}'::jsonb));
  EXCEPTION WHEN others THEN NULL;
  END;
  RETURN new;
END $$;

CREATE OR REPLACE FUNCTION public.ensure_my_profile()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT id, email, raw_user_meta_data INTO a FROM auth.users WHERE id=auth.uid();
  PERFORM public.ensure_user_row(a.id, a.email, COALESCE(a.raw_user_meta_data,'{}'::jsonb));
  UPDATE users SET last_seen=now() WHERE id=auth.uid();
END $$;
GRANT EXECUTE ON FUNCTION public.ensure_my_profile() TO authenticated;

-- Backfill missing profiles
DO $$ DECLARE a record; BEGIN
  FOR a IN SELECT id,email,raw_user_meta_data FROM auth.users au WHERE NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=au.id) LOOP
    PERFORM public.ensure_user_row(a.id, a.email, COALESCE(a.raw_user_meta_data,'{}'::jsonb));
  END LOOP;
END $$;

-- Encryption columns
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS public_key text,
  ADD COLUMN IF NOT EXISTS key_backup text,
  ADD COLUMN IF NOT EXISTS key_salt text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS encrypted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS keys jsonb;

-- Column-level privacy on users: hide email, password_hash, key backup
REVOKE SELECT, UPDATE, INSERT, DELETE ON public.users FROM authenticated;
REVOKE ALL ON public.users FROM anon;
GRANT SELECT (id, username, display_name, avatar_url, about, last_seen, public_key, created_at) ON public.users TO authenticated;
GRANT UPDATE (display_name, avatar_url, about, last_seen) ON public.users TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_key_backup()
RETURNS TABLE(public_key text, key_backup text, key_salt text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public_key, key_backup, key_salt FROM users WHERE id=auth.uid()
$$;
GRANT EXECUTE ON FUNCTION public.get_my_key_backup() TO authenticated;

CREATE OR REPLACE FUNCTION public.set_my_keys(_public_key text, _backup text, _salt text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  UPDATE users SET public_key=_public_key, key_backup=_backup, key_salt=_salt, updated_at=now() WHERE id=auth.uid();
END $$;
GRANT EXECUTE ON FUNCTION public.set_my_keys(text,text,text) TO authenticated;

-- DMs open instantly for both sides
CREATE OR REPLACE FUNCTION public.start_direct(_other uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid; BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _other = auth.uid() THEN RAISE EXCEPTION 'Cannot message yourself'; END IF;
  PERFORM public.ensure_my_profile();
  IF NOT EXISTS(SELECT 1 FROM users WHERE id=_other) THEN RAISE EXCEPTION 'That person does not exist'; END IF;
  SELECT c.id INTO cid FROM conversations c
    JOIN conversation_participants a ON a.conversation_id=c.id AND a.user_id=auth.uid()
    JOIN conversation_participants b ON b.conversation_id=c.id AND b.user_id=_other
    WHERE c.type='direct' LIMIT 1;
  IF cid IS NOT NULL THEN
    UPDATE conversation_participants SET status='accepted' WHERE conversation_id=cid;
    RETURN cid; END IF;
  INSERT INTO conversations(type) VALUES ('direct') RETURNING id INTO cid;
  INSERT INTO conversation_participants(conversation_id,user_id,status) VALUES (cid,auth.uid(),'accepted'),(cid,_other,'accepted');
  RETURN cid; END $$;

CREATE OR REPLACE FUNCTION public.create_group(_name text, _members uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid; BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  PERFORM public.ensure_my_profile();
  INSERT INTO conversations(type,name) VALUES ('group',_name) RETURNING id INTO cid;
  INSERT INTO conversation_participants(conversation_id,user_id,status)
    SELECT cid, u, 'accepted' FROM (SELECT DISTINCT unnest(_members || auth.uid()) u) x
    WHERE EXISTS(SELECT 1 FROM users WHERE id=x.u);
  RETURN cid; END $$;

UPDATE public.conversation_participants SET status='accepted' WHERE status='pending';

-- All my conversations with members and last activity
CREATE OR REPLACE FUNCTION public.my_conversations()
RETURNS TABLE(id uuid, type text, name text, created_at timestamptz, member_ids uuid[], last_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT c.id, c.type, c.name, c.created_at,
    (SELECT array_agg(p2.user_id) FROM conversation_participants p2 WHERE p2.conversation_id=c.id),
    COALESCE((SELECT max(m.created_at) FROM messages m WHERE m.conversation_id=c.id), c.created_at)
  FROM conversations c
  WHERE EXISTS(SELECT 1 FROM conversation_participants p WHERE p.conversation_id=c.id AND p.user_id=auth.uid())
  ORDER BY 6 DESC
$$;
GRANT EXECUTE ON FUNCTION public.my_conversations() TO authenticated;

CREATE OR REPLACE FUNCTION public.channel_member_ids(_chid uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT array_agg(m.user_id) FROM channels c JOIN server_members m ON m.server_id=c.server_id
  WHERE c.id=_chid AND public.can_access_channel(_chid)
$$;
GRANT EXECUTE ON FUNCTION public.channel_member_ids(uuid) TO authenticated;

-- realtime for new conversations in list
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND tablename='conversations') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
  END IF;
END $$;