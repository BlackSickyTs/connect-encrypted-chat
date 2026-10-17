-- 3 messages per second per sender
create or replace function public.enforce_message_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.messages
      where sender_id = new.sender_id
        and created_at > now() - interval '1 second') >= 3 then
    raise exception 'Slow down: you can send at most 3 messages per second.';
  end if;
  return new;
end;
$$;

drop trigger if exists messages_rate_limit on public.messages;
create trigger messages_rate_limit
before insert on public.messages
for each row execute function public.enforce_message_rate_limit();

-- 2 servers per 12 hours per creator
create or replace function public.enforce_server_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.servers
      where created_by = new.created_by
        and created_at > now() - interval '12 hours') >= 2 then
    raise exception 'You can create at most 2 servers every 12 hours.';
  end if;
  return new;
end;
$$;

drop trigger if exists servers_rate_limit on public.servers;
create trigger servers_rate_limit
before insert on public.servers
for each row execute function public.enforce_server_rate_limit();

revoke all on function public.enforce_message_rate_limit() from public, anon, authenticated;
revoke all on function public.enforce_server_rate_limit() from public, anon, authenticated;