create table public.rooms (
  code text primary key check (code ~ '^[A-Z2-9]{6}$'),
  room jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rooms_created_at on public.rooms (created_at);
create index rooms_updated_at on public.rooms (updated_at);

-- Só a função do servidor acessa: os segredos dos jogadores ficam aqui.
alter table public.rooms enable row level security;
revoke all on public.rooms from anon, authenticated;
grant select, insert, update, delete on public.rooms to service_role;

-- Cria sala com limpeza de salas paradas há 30 dias e teto contra abuso.
create function public.create_room(p_code text, p_room jsonb) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.rooms where updated_at < now() - interval '30 days';
  if (select count(*) from public.rooms where created_at > now() - interval '1 hour') >= 1000 then
    return false;
  end if;
  insert into public.rooms (code, room) values (p_code, p_room) on conflict do nothing;
  return found;
end $$;
revoke all on function public.create_room(text, jsonb) from public, anon, authenticated;
grant execute on function public.create_room(text, jsonb) to service_role;
