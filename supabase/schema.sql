-- Run once in a fresh Supabase project, as project owner.
begin;
create table public.family_members (user_id uuid primary key references auth.users(id) on delete cascade, display_name text not null, role text not null check(role in ('parent','child')));
create table public.trip_items (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('trip','schedule','flight','hotel','car','checklist','place','emergency','expense','notice','english','diary')),
 title text not null check(char_length(title) between 1 and 200),
 day date, time_local time, city text, address text, details text,
 state text not null default 'planned' check(state in ('planned','confirmed','done','cancelled','candidate')),
 owner_id uuid references auth.users(id) on delete set null,
 private boolean not null default false,
 amount numeric(12,2) check(amount>=0), currency text check(currency in ('USD','KRW')),
 updated_at timestamptz not null default now(), version integer not null default 1
);
create table public.trip_signal (id integer primary key check(id=1), revision bigint not null default 0);
insert into public.trip_signal(id) values(1);
create table public.change_logs (id bigint generated always as identity primary key, item_id uuid not null, action text not null, actor uuid, happened_at timestamptz not null default now());
create function public.family_role() returns text language sql stable security definer set search_path='' as $$ select role from public.family_members where user_id=auth.uid() $$;
revoke all on function public.family_role() from public;
grant execute on function public.family_role() to authenticated;
alter table public.family_members enable row level security;
alter table public.trip_items enable row level security;
alter table public.trip_signal enable row level security;
revoke all on public.trip_signal from anon,authenticated;
grant select on public.trip_signal to authenticated;
create policy signal_read on public.trip_signal for select to authenticated using(public.family_role() in ('parent','child'));
alter table public.change_logs enable row level security;
revoke all on public.family_members,public.trip_items,public.change_logs from anon,authenticated;
grant select on public.family_members to authenticated;
grant select,insert,update,delete on public.trip_items to authenticated;
grant select on public.change_logs to authenticated;
create policy members_read on public.family_members for select to authenticated using(user_id=auth.uid() or public.family_role()='parent');
create policy item_read on public.trip_items for select to authenticated using(public.family_role()='parent' or (public.family_role()='child' and not private and kind not in ('expense') and (kind<>'checklist' or owner_id is null or owner_id=auth.uid())));
create policy parent_insert on public.trip_items for insert to authenticated with check(public.family_role()='parent');
create policy parent_update on public.trip_items for update to authenticated using(public.family_role()='parent') with check(public.family_role()='parent');
create policy parent_delete on public.trip_items for delete to authenticated using(public.family_role()='parent');
create policy child_update on public.trip_items for update to authenticated using(public.family_role()='child' and kind='checklist' and owner_id=auth.uid() and not private) with check(public.family_role()='child' and kind='checklist' and owner_id=auth.uid() and not private);
create policy logs_read on public.change_logs for select to authenticated using(public.family_role()='parent');
create function public.guard_item() returns trigger language plpgsql set search_path='' as $$
begin
 if public.family_role()='child' and (to_jsonb(new)-'state'-'updated_at'-'version') is distinct from (to_jsonb(old)-'state'-'updated_at'-'version') then raise exception 'Child may change checklist status only'; end if;
 new.updated_at=now(); new.version=old.version+1; return new;
end $$;
create trigger guard_item before update on public.trip_items for each row execute function public.guard_item();
create function public.log_item() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.change_logs(item_id,action,actor) values(case when TG_OP='DELETE' then old.id else new.id end,TG_OP,auth.uid()); update public.trip_signal set revision=revision+1 where id=1; return null; end $$;
create trigger log_item after insert or update or delete on public.trip_items for each row execute function public.log_item();
-- Private bucket; parent-only. No public URL.
insert into storage.buckets(id,name,public,file_size_limit) values('trip-docs','trip-docs',false,10485760);
create policy docs_read on storage.objects for select to authenticated using(bucket_id='trip-docs' and public.family_role()='parent');
create policy docs_insert on storage.objects for insert to authenticated with check(bucket_id='trip-docs' and public.family_role()='parent');
create policy docs_delete on storage.objects for delete to authenticated using(bucket_id='trip-docs' and public.family_role()='parent');
commit;
-- Optional Realtime publication (the client uses automatic polling as reliable fallback).
alter publication supabase_realtime add table public.trip_signal;
