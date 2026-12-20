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

