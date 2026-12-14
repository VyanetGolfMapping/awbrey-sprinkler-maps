-- Awbrey Glen sprinkler editor: shared saved edits
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.hole_edits (
  hole int primary key check (hole between 1 and 18),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.hole_edits enable row level security;
drop policy if exists "public read" on public.hole_edits;
create policy "public read" on public.hole_edits for select to anon, authenticated using (true);
grant select on public.hole_edits to anon, authenticated;

create or replace function public.editor_check(p_pass text) returns boolean
language sql security definer set search_path = public, extensions as $$
  select encode(extensions.digest(p_pass, 'sha256'), 'hex') = '2bf86b496c3d32ca70d6e0b44744693a849e9cde22a920d64d4bd595561b7b84';
$$;

create or replace function public.save_hole_edits(p_pass text, p_hole int, p_data jsonb) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if encode(extensions.digest(p_pass, 'sha256'), 'hex') <> '2bf86b496c3d32ca70d6e0b44744693a849e9cde22a920d64d4bd595561b7b84' then
    raise exception 'bad passcode';
  end if;
  if p_data is null or p_data = '{}'::jsonb then
    delete from public.hole_edits where hole = p_hole;
  else
    insert into public.hole_edits(hole, data, updated_at) values (p_hole, p_data, now())
    on conflict (hole) do update set data = excluded.data, updated_at = now();
  end if;
  return true;
end;
$$;

revoke all on function public.save_hole_edits(text,int,jsonb) from public;
revoke all on function public.editor_check(text) from public;
grant execute on function public.save_hole_edits(text,int,jsonb) to anon, authenticated;
grant execute on function public.editor_check(text) to anon, authenticated;
