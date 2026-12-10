-- Team area, phase 4: the "things we want to do" backlog, with one vote per member.

create type public.team_idea_status as enum ('open', 'approved', 'dropped', 'task');

create table public.team_ideas (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 200),
  description  text not null default '' check (char_length(description) <= 5000),
  author_id    uuid references public.team_people (id) on delete set null default private.team_person_id(),
  status       public.team_idea_status not null default 'open',
  -- Set when the idea became a card on the kanban.
  task_id      uuid references public.team_tasks (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index team_ideas_status_idx on public.team_ideas (status, created_at desc);

create trigger team_ideas_touch_updated_at before update on public.team_ideas
  for each row execute function public.touch_updated_at();

-- Only managers decide (approve, drop, turn into a task or reopen).
create function private.team_idea_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status and not private.is_team_manager() then
    raise exception 'Only managers change the status of an idea' using errcode = 'P0001', hint = 'manager_only';
  end if;
  return new;
end;
$$;
create trigger team_ideas_status before update on public.team_ideas
  for each row execute function private.team_idea_status();

create table public.team_idea_votes (
  idea_id     uuid not null references public.team_ideas (id) on delete cascade,
  person_id   uuid not null references public.team_people (id) on delete cascade default private.team_person_id(),
  created_at  timestamptz not null default now(),
  primary key (idea_id, person_id)
);
create index team_idea_votes_person_idx on public.team_idea_votes (person_id);

alter table public.team_ideas      enable row level security;
alter table public.team_idea_votes enable row level security;

create policy "team reads ideas" on public.team_ideas
  for select to authenticated using ((select private.is_team_member()));
create policy "team adds ideas" on public.team_ideas
  for insert to authenticated with check ((select private.is_team_member()) and status = 'open');
create policy "authors and managers edit ideas" on public.team_ideas
  for update to authenticated
  using ((select private.is_team_manager()) or author_id = (select private.team_person_id()))
  with check ((select private.is_team_member()));
create policy "authors and managers delete ideas" on public.team_ideas
  for delete to authenticated
  using ((select private.is_team_manager()) or (author_id = (select private.team_person_id()) and status = 'open'));

-- Votes: everyone sees them; each member only casts or withdraws their own.
create policy "team reads votes" on public.team_idea_votes
  for select to authenticated using ((select private.is_team_member()));
create policy "members cast their vote" on public.team_idea_votes
  for insert to authenticated with check (person_id = (select private.team_person_id()));
create policy "members withdraw their vote" on public.team_idea_votes
  for delete to authenticated using (person_id = (select private.team_person_id()));
