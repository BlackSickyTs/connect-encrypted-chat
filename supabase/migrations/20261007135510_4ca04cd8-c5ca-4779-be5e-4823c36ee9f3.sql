CREATE OR REPLACE FUNCTION public.add_message_keys(_mid uuid, _keys jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
      allowed := EXISTS(SELECT 1 FROM channels c JOIN server_members s ON s.server_id=c.server_id WHERE c.id=m.channel_id AND s.user_id::text=k);
    END IF;
    IF allowed THEN
      UPDATE messages SET keys = COALESCE(keys,'{}'::jsonb) || jsonb_build_object(k, v) WHERE id=_mid;
    END IF;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.add_message_keys(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_message_keys(uuid, jsonb) TO authenticated;