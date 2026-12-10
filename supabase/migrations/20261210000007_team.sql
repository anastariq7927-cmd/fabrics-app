-- Internal team area (/interne): the members who sign in, plus people without a login who can
-- still be put in charge of work. Tasks, purchases, ideas and events come in later migrations.

create type public.team_role as enum ('member', 'manager');

-- Everyone who can be assigned something. A member is a person with a user_id; a person without
-- one is just a name (an outside helper, a supplier contact…).
create table public.team_people (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid unique references auth.users (id) on delete set null,
  name        text not null check (char_length(name) between 1 and 80),
  email       text check (email is null or char_length(email) between 3 and 254),
  color       text not null default '#8c1236' check (color ~ '^#[0-9a-fA-F]{6}$'),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index team_people_email_idx on public.team_people (lower(email)) where email is not null;
create index team_people_active_idx on public.team_people (active, name);

create trigger team_people_touch_updated_at before update on public.team_people
  for each row execute function public.touch_updated_at();

-- Who may open /interne. Kept apart from public.admins: a team member does not get the site admin.
create table public.team_members (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  person_id   uuid not null unique references public.team_people (id) on delete restrict,
  role        public.team_role not null default 'member',
  created_at  timestamptz not null default now()
);

create function private.is_team_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where user_id = (select auth.uid()));
$$;

create function private.is_team_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where user_id = (select auth.uid()) and role = 'manager');
$$;

-- The team can never be left without a manager, whoever removes or demotes the last one.
create function private.team_keep_one_manager() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.role = 'manager'
     and (tg_op = 'DELETE' or new.role <> 'manager')
     and not exists (select 1 from public.team_members where role = 'manager' and user_id <> old.user_id) then
    raise exception 'The team needs at least one manager' using errcode = 'P0001', hint = 'last_manager';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger team_members_keep_one_manager before update or delete on public.team_members
  for each row execute function private.team_keep_one_manager();

alter table public.team_people  enable row level security;
alter table public.team_members enable row level security;

-- People: every member reads and edits them (no delete: people are deactivated, so the history
-- of who did what stays readable).
create policy "team reads people" on public.team_people
  for select to authenticated using ((select private.is_team_member()));
create policy "team adds people" on public.team_people
  for insert to authenticated with check ((select private.is_team_member()));
create policy "team edits people" on public.team_people
  for update to authenticated using ((select private.is_team_member())) with check ((select private.is_team_member()));

-- Members: the team sees who is in it; only managers change it.
create policy "team reads members" on public.team_members
  for select to authenticated using ((select private.is_team_member()));
create policy "managers add members" on public.team_members
  for insert to authenticated with check ((select private.is_team_manager()));
create policy "managers edit members" on public.team_members
  for update to authenticated using ((select private.is_team_manager())) with check ((select private.is_team_manager()));
create policy "managers remove members" on public.team_members
  for delete to authenticated using ((select private.is_team_manager()));

-- Bootstrap: today's site admins start as the team's managers, so someone can invite the others.
with admin_users as (
  select a.user_id, u.email,
         left(coalesce(nullif(u.raw_user_meta_data ->> 'name', ''), split_part(u.email, '@', 1)), 80) as name
  from public.admins a
  join auth.users u on u.id = a.user_id
),
people as (
  insert into public.team_people (user_id, name, email)
  select user_id, name, email from admin_users
  returning id, user_id
)
insert into public.team_members (user_id, person_id, role)
select user_id, id, 'manager' from people;
