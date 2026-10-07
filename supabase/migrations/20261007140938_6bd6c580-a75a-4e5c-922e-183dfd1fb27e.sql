ALTER FUNCTION public.mark_chat_read(text, uuid) SECURITY DEFINER;
ALTER FUNCTION public.mark_chat_read(text, uuid) SET search_path = public;
ALTER FUNCTION public.my_unread_counts() SECURITY DEFINER;
ALTER FUNCTION public.my_unread_counts() SET search_path = public;