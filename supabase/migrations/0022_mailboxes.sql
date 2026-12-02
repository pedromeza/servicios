-- =====================================================================
--  Correos PGPM: buzones creados en el servidor de correo (mailcow)
--  desde la app, ligados a la suscripción y al cliente. Son aparte del
--  correo del cliente que ya guarda la suscripción.
--  Ejecuta este archivo en Supabase > SQL Editor > New query
-- =====================================================================
create table if not exists public.mailboxes (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default public.app_owner() references auth.users(id) on delete cascade,
  subscription_id  uuid references public.subscriptions(id) on delete set null,
  client_id        uuid references public.clients(id) on delete set null,
  address          text not null unique,               -- usuario@dominio
  password_enc     text,                               -- contraseña del buzón (cifrada)
  created_at       timestamptz not null default now()
);
create index if not exists mailboxes_user_idx on public.mailboxes(user_id, created_at desc);
create index if not exists mailboxes_sub_idx  on public.mailboxes(subscription_id);
create index if not exists mailboxes_client_idx on public.mailboxes(client_id);

alter table public.mailboxes enable row level security;
drop policy if exists "equipo_lee" on public.mailboxes;
drop policy if exists "dueno_inserta" on public.mailboxes;
drop policy if exists "dueno_edita" on public.mailboxes;
drop policy if exists "dueno_borra" on public.mailboxes;
create policy "equipo_lee"    on public.mailboxes for select to authenticated using (user_id = public.app_owner());
create policy "dueno_inserta" on public.mailboxes for insert to authenticated with check (user_id = (select auth.uid()));
create policy "dueno_edita"   on public.mailboxes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dueno_borra"   on public.mailboxes for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.mailboxes from anon;

notify pgrst, 'reload schema';
