GRANT SELECT ON public.messages, public.channels, public.server_members, public.conversation_participants TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.message_receipts TO authenticated;
GRANT ALL ON public.messages, public.channels, public.server_members, public.conversation_participants, public.message_receipts TO service_role;
ALTER FUNCTION public.mark_chat_read(text, uuid) SECURITY INVOKER;
ALTER FUNCTION public.my_unread_counts() SECURITY INVOKER;