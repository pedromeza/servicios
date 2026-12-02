-- =====================================================================
--  Correos PGPM: depuración. Cuando la suscripción deja de estar activa
--  el buzón se desactiva (disabled_at) y a los 60 días se borra.
--  Ejecuta este archivo en Supabase > SQL Editor > New query
-- =====================================================================
alter table public.mailboxes add column if not exists disabled_at timestamptz;  -- desde cuándo está desactivado en el servidor

notify pgrst, 'reload schema';
