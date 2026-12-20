-- Stal-app Les Tanques: eenmalig uitvoeren in Supabase > SQL Editor > New query > Run
create table if not exists public.horses (
  id text primary key,
  name text not null,
  locs jsonb not null default '[]'::jsonb,
  t jsonb not null default '{}'::jsonb,
  ph jsonb,
  upd bigint not null default 0
);
alter table public.horses enable row level security;
grant select, insert, update, delete on public.horses to authenticated;
drop policy if exists "stal lezen" on public.horses;
drop policy if exists "stal schrijven" on public.horses;
create policy "stal lezen" on public.horses for select to authenticated using (true);
create policy "stal schrijven" on public.horses for all to authenticated using (true) with check (true);

-- live bijwerken op alle telefoons
do $$ begin
  alter publication supabase_realtime add table public.horses;
exception when duplicate_object then null; end $$;

-- foto's
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/jpeg'])
on conflict (id) do nothing;
drop policy if exists "fotos uploaden" on storage.objects;
drop policy if exists "fotos vervangen" on storage.objects;
create policy "fotos uploaden" on storage.objects for insert to authenticated with check (bucket_id = 'fotos');
create policy "fotos vervangen" on storage.objects for update to authenticated using (bucket_id = 'fotos');


-- ===== Rollen: kijkers en editors =====
-- Iedereen die kan inloggen mag kijken. Alleen e-mailadressen in public.editors mogen wijzigen.
create table if not exists public.editors (email text primary key);
alter table public.editors enable row level security;
revoke all on public.editors from anon, authenticated;

create or replace function public.is_editor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.editors where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.is_editor() from public, anon;
grant execute on function public.is_editor() to authenticated;

drop policy if exists "stal schrijven" on public.horses;
drop policy if exists "stal toevoegen" on public.horses;
drop policy if exists "stal wijzigen" on public.horses;
drop policy if exists "stal verwijderen" on public.horses;
create policy "stal toevoegen" on public.horses for insert to authenticated with check (public.is_editor());
create policy "stal wijzigen" on public.horses for update to authenticated using (public.is_editor()) with check (public.is_editor());
create policy "stal verwijderen" on public.horses for delete to authenticated using (public.is_editor());

drop policy if exists "fotos uploaden" on storage.objects;
drop policy if exists "fotos vervangen" on storage.objects;
create policy "fotos uploaden" on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and public.is_editor());
create policy "fotos vervangen" on storage.objects for update to authenticated using (bucket_id = 'fotos' and public.is_editor());

-- ===== Kijken zonder inloggen (alleen lezen) =====
grant select on public.horses to anon;
drop policy if exists "stal lezen" on public.horses;
create policy "stal lezen" on public.horses for select to anon, authenticated using (true);
