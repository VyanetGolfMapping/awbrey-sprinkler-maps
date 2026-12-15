-- Awbrey Glen sprinkler maps: per-head maintenance log (shared entries)
-- Run this once in Supabase > SQL Editor > New query > paste > Run. Safe to run again.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.head_logs (
  id bigserial primary key,
  hole int not null check (hole between 1 and 18),
  head_id text not null check (char_length(head_id) between 1 and 40),
  log_date date not null,
  name text not null check (char_length(name) between 1 and 80),
  description text not null check (char_length(description) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists head_logs_hole_head_idx on public.head_logs (hole, head_id);

-- Everyone can read. Nobody can write directly; writes only go through the two functions below.
alter table public.head_logs enable row level security;
drop policy if exists "public read" on public.head_logs;
create policy "public read" on public.head_logs for select to anon, authenticated using (true);
revoke all on public.head_logs from anon, authenticated;
grant select on public.head_logs to anon, authenticated;

-- Same passcode check as the sprinkler editor (SHA-256 of the passcode, compared on the server).
create or replace function public.add_head_log(p_pass text, p_hole int, p_head text, p_date date, p_name text, p_desc text)
returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id bigint;
  v_head text := btrim(coalesce(p_head, ''));
  v_name text := btrim(coalesce(p_name, ''));
  v_desc text := btrim(coalesce(p_desc, ''));
begin
  if p_pass is null or encode(extensions.digest(p_pass, 'sha256'), 'hex') <> '2bf86b496c3d32ca70d6e0b44744693a849e9cde22a920d64d4bd595561b7b84' then
    raise exception 'bad passcode';
  end if;
  if p_hole is null or p_hole not between 1 and 18 then raise exception 'hole must be 1 to 18'; end if;
  if p_date is null then raise exception 'date is required'; end if;
  if char_length(v_head) not between 1 and 40 then raise exception 'head id is required (max 40 characters)'; end if;
  if char_length(v_name) not between 1 and 80 then raise exception 'name is required (max 80 characters)'; end if;
  if char_length(v_desc) not between 1 and 2000 then raise exception 'job description is required (max 2000 characters)'; end if;
  insert into public.head_logs (hole, head_id, log_date, name, description)
  values (p_hole, v_head, p_date, v_name, v_desc)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.delete_head_log(p_pass text, p_id bigint)
returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare v_n int;
begin
  if p_pass is null or encode(extensions.digest(p_pass, 'sha256'), 'hex') <> '2bf86b496c3d32ca70d6e0b44744693a849e9cde22a920d64d4bd595561b7b84' then
    raise exception 'bad passcode';
  end if;
  delete from public.head_logs where id = p_id;
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

revoke all on function public.add_head_log(text,int,text,date,text,text) from public;
revoke all on function public.delete_head_log(text,bigint) from public;
grant execute on function public.add_head_log(text,int,text,date,text,text) to anon, authenticated;
grant execute on function public.delete_head_log(text,bigint) to anon, authenticated;

-- Make the new table and functions available to the website right away.
notify pgrst, 'reload schema';
