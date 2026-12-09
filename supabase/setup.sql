-- Trail Summit: database online untuk pengaturan game dan riwayat hasil.
-- Jalankan sekali di Supabase: SQL Editor > New query > tempel semua > Run.
-- WAJIB: ganti GANTI_PASSWORD_ADMIN di bagian paling bawah dengan password kamu sendiri.

create extension if not exists pgcrypto with schema extensions;

-- Pengaturan game (satu baris, id = 'main')
create table if not exists public.app_config (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Password admin (disimpan sebagai hash, tidak bisa dibaca dari luar)
create table if not exists public.app_secret (
  id int primary key default 1 check (id = 1),
  pin_hash text not null
);

-- Riwayat hasil game
create table if not exists public.game_results (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  game text,
  title text,
  mode text,
  players int,
  data jsonb
);

alter table public.app_config   enable row level security;
alter table public.app_secret   enable row level security;
alter table public.game_results enable row level security;

-- Semua orang boleh membaca pengaturan (dibutuhkan layar host di laptop mana pun)
drop policy if exists "baca pengaturan" on public.app_config;
create policy "baca pengaturan" on public.app_config for select to anon, authenticated using (true);

-- Layar host boleh menambah hasil game, tapi tidak bisa membaca/mengubah/menghapus
drop policy if exists "tambah hasil" on public.game_results;
create policy "tambah hasil" on public.game_results for insert to anon, authenticated
  with check (octet_length(coalesce(data::text, '')) < 200000);

grant usage on schema public to anon, authenticated;
grant select on public.app_config to anon, authenticated;
grant insert on public.game_results to anon, authenticated;
revoke all on public.app_secret from anon, authenticated;

-- Cek password admin
create or replace function public._cek_password(p_pin text) returns boolean
language sql security definer set search_path = public, extensions as $$
  select exists (select 1 from public.app_secret where id = 1 and pin_hash = extensions.crypt(p_pin, pin_hash));
$$;
revoke execute on function public._cek_password(text) from public, anon, authenticated;

-- Simpan pengaturan (perlu password admin)
create or replace function public.save_config(p_pin text, p_data jsonb) returns timestamptz
language plpgsql security definer set search_path = public, extensions as $$
declare t timestamptz := now();
begin
  if not public._cek_password(p_pin) then raise exception 'Password admin salah'; end if;
  insert into public.app_config (id, data, updated_at) values ('main', p_data, t)
  on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at;
  return t;
end $$;

-- Lihat riwayat hasil (perlu password admin)
create or replace function public.get_results(p_pin text, p_limit int default 30)
returns setof public.game_results
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public._cek_password(p_pin) then raise exception 'Password admin salah'; end if;
  return query select * from public.game_results order by created_at desc limit least(greatest(p_limit, 1), 200);
end $$;

revoke execute on function public.save_config(text, jsonb) from public;
revoke execute on function public.get_results(text, int) from public;
grant execute on function public.save_config(text, jsonb) to anon, authenticated;
grant execute on function public.get_results(text, int) to anon, authenticated;

-- Password admin. Ganti teks di dalam tanda kutip, lalu Run.
-- Untuk mengganti password nanti, jalankan ulang baris ini saja dengan password baru.
insert into public.app_secret (id, pin_hash)
values (1, extensions.crypt('GANTI_PASSWORD_ADMIN', extensions.gen_salt('bf')))
on conflict (id) do update set pin_hash = excluded.pin_hash;
