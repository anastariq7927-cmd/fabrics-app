-- Team area, phase 5: events of the shared calendar (task due dates are shown next to them).

create type public.team_event_kind as enum ('meeting', 'fair', 'delivery', 'other');

create table public.team_events (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 200),
  description  text not null default '' check (char_length(description) <= 3000),
  kind         public.team_event_kind not null default 'meeting',
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  -- All-day events ignore the time of starts_at / ends_at.
  all_day      boolean not null default false,
  location     text check (char_length(location) <= 200),
  created_by   uuid references public.team_people (id) on delete set null default private.team_person_id(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index team_events_starts_idx on public.team_events (starts_at);

create trigger team_events_touch_updated_at before update on public.team_events
  for each row execute function public.touch_updated_at();

create table public.team_event_people (
  event_id   uuid not null references public.team_events (id) on delete cascade,
  person_id  uuid not null references public.team_people (id) on delete cascade,
  primary key (event_id, person_id)
);
create index team_event_people_person_idx on public.team_event_people (person_id);

alter table public.team_events       enable row level security;
alter table public.team_event_people enable row level security;

create policy "team manages events" on public.team_events
  for all to authenticated using ((select private.is_team_member())) with check ((select private.is_team_member()));
create policy "team manages event people" on public.team_event_people
  for all to authenticated using ((select private.is_team_member())) with check ((select private.is_team_member()));
