CREATE TABLE public.message_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, user_id)
);

GRANT SELECT, INSERT, UPDATE ON public.message_receipts TO authenticated;
GRANT ALL ON public.message_receipts TO service_role;

ALTER TABLE public.message_receipts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "receipt read own or sent"
ON public.message_receipts FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.id = message_id AND m.sender_id = auth.uid()
  )
);

CREATE POLICY "receipt create own accessible message"
ON public.message_receipts FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.id = message_id
      AND m.sender_id <> auth.uid()
      AND (
        (m.conversation_id IS NOT NULL AND public.is_conv_member(m.conversation_id))
        OR (m.channel_id IS NOT NULL AND public.can_access_channel(m.channel_id))
      )
  )
);

CREATE POLICY "receipt update own"
ON public.message_receipts FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE INDEX message_receipts_user_message_idx
  ON public.message_receipts(user_id, message_id);
CREATE INDEX message_receipts_message_idx
  ON public.message_receipts(message_id);

CREATE OR REPLACE FUNCTION public.touch_message_receipt_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

CREATE TRIGGER message_receipts_updated_at
BEFORE UPDATE ON public.message_receipts
FOR EACH ROW EXECUTE FUNCTION public.touch_message_receipt_updated_at();

CREATE OR REPLACE FUNCTION public.mark_chat_read(_kind text, _target_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _kind = 'conv' THEN
    IF NOT public.is_conv_member(_target_id) THEN RAISE EXCEPTION 'not allowed'; END IF;
    INSERT INTO public.message_receipts(message_id, user_id, read_at)
    SELECT m.id, auth.uid(), now()
    FROM public.messages m
    WHERE m.conversation_id = _target_id AND m.sender_id <> auth.uid()
    ON CONFLICT (message_id, user_id) DO UPDATE SET read_at = EXCLUDED.read_at;
  ELSIF _kind = 'channel' THEN
    IF NOT public.can_access_channel(_target_id) THEN RAISE EXCEPTION 'not allowed'; END IF;
    INSERT INTO public.message_receipts(message_id, user_id, read_at)
    SELECT m.id, auth.uid(), now()
    FROM public.messages m
    WHERE m.channel_id = _target_id AND m.sender_id <> auth.uid()
    ON CONFLICT (message_id, user_id) DO UPDATE SET read_at = EXCLUDED.read_at;
  ELSE
    RAISE EXCEPTION 'invalid chat type';
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.mark_chat_read(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_chat_read(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.my_unread_counts()
RETURNS TABLE(target_type text, target_id uuid, unread_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'conv'::text, m.conversation_id, count(*)
  FROM public.messages m
  JOIN public.conversation_participants cp
    ON cp.conversation_id = m.conversation_id AND cp.user_id = auth.uid()
  WHERE m.sender_id <> auth.uid()
    AND m.created_at >= cp.joined_at
    AND NOT EXISTS (
      SELECT 1 FROM public.message_receipts r
      WHERE r.message_id = m.id AND r.user_id = auth.uid()
    )
  GROUP BY m.conversation_id
  UNION ALL
  SELECT 'channel'::text, m.channel_id, count(*)
  FROM public.messages m
  JOIN public.channels c ON c.id = m.channel_id
  JOIN public.server_members sm
    ON sm.server_id = c.server_id AND sm.user_id = auth.uid()
  WHERE m.sender_id <> auth.uid()
    AND m.created_at >= sm.joined_at
    AND NOT EXISTS (
      SELECT 1 FROM public.message_receipts r
      WHERE r.message_id = m.id AND r.user_id = auth.uid()
    )
  GROUP BY m.channel_id
$$;

REVOKE EXECUTE ON FUNCTION public.my_unread_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_unread_counts() TO authenticated;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'message_receipts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.message_receipts;
  END IF;
END $$;