-- Team area, phase 2: the task kanban (columns, people in charge, labels, checklist, comments, history).

-- The signed-in member's person card; used by policies and triggers to know "who did it".
create function private.team_person_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select person_id from public.team_members where user_id = (select auth.uid());
$$;

create type public.team_task_status as enum ('todo', 'doing', 'review', 'done');
create type public.team_priority as enum ('low', 'medium', 'high', 'urgent');

create table public.team_labels (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(name) between 1 and 40),
  color       text not null default '#4b5563' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at  timestamptz not null default now()
);

create table public.team_tasks (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (char_length(title) between 1 and 200),
  description   text not null default '' check (char_length(description) <= 5000),
  status        public.team_task_status not null default 'todo',
  -- Order inside a column: a card dropped between two others takes the midpoint.
  position      double precision not null default 0,
  priority      public.team_priority not null default 'medium',
  start_date    date,
  due_date      date,
  archived      boolean not null default false,
  created_by    uuid references public.team_people (id) on delete set null default private.team_person_id(),
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (start_date is null or due_date is null or due_date >= start_date)
);
create index team_tasks_board_idx on public.team_tasks (archived, status, position);
create index team_tasks_due_idx on public.team_tasks (due_date) where due_date is not null;

create trigger team_tasks_touch_updated_at before update on public.team_tasks
  for each row execute function public.touch_updated_at();

-- Done cards remember when they were finished.
create function private.team_task_completed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;
create trigger team_tasks_completed before insert or update of status on public.team_tasks
  for each row execute function private.team_task_completed();

create table public.team_task_assignees (
  task_id    uuid not null references public.team_tasks (id) on delete cascade,
  person_id  uuid not null references public.team_people (id) on delete cascade,
  primary key (task_id, person_id)
);
create index team_task_assignees_person_idx on public.team_task_assignees (person_id);

create table public.team_task_labels (
  task_id   uuid not null references public.team_tasks (id) on delete cascade,
  label_id  uuid not null references public.team_labels (id) on delete cascade,
  primary key (task_id, label_id)
);
create index team_task_labels_label_idx on public.team_task_labels (label_id);

create table public.team_task_checklist (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.team_tasks (id) on delete cascade,
  text        text not null check (char_length(text) between 1 and 300),
  done        boolean not null default false,
  position    double precision not null default 0,
  created_at  timestamptz not null default now()
);
create index team_task_checklist_task_idx on public.team_task_checklist (task_id, position);

create table public.team_task_comments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.team_tasks (id) on delete cascade,
  author_id   uuid references public.team_people (id) on delete set null default private.team_person_id(),
  body        text not null check (char_length(body) between 1 and 4000),
  created_at  timestamptz not null default now()
);
create index team_task_comments_task_idx on public.team_task_comments (task_id, created_at);

-- History of a card: created, moved, edited… `data` holds the details (e.g. {"from":"todo","to":"doing"}).
create table public.team_task_events (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.team_tasks (id) on delete cascade,
  actor_id    uuid references public.team_people (id) on delete set null default private.team_person_id(),
  type        text not null check (type in ('created', 'moved', 'updated', 'archived', 'restored')),
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index team_task_events_task_idx on public.team_task_events (task_id, created_at desc);

alter table public.team_labels          enable row level security;
alter table public.team_tasks           enable row level security;
alter table public.team_task_assignees  enable row level security;
alter table public.team_task_labels     enable row level security;
alter table public.team_task_checklist  enable row level security;
alter table public.team_task_comments   enable row level security;
alter table public.team_task_events     enable row level security;

create policy "team manages labels" on public.team_labels
  for all to authenticated using ((select private.is_team_member())) with check ((select private.is_team_member()));
create policy "team manages tasks" on public.team_tasks
  for all to authenticated using ((select private.is_team_member())) with check ((select private.is_team_member()));
create policy "team manages assignees" on public.team_task_assignees
  for all to authenticated using ((select private.is_team_member())) with check ((select private.is_team_member()));
create policy "team manages task labels" on public.team_task_labels
  for all to authenticated using ((select private.is_team_member())) with check ((select private.is_team_member()));
create policy "team manages checklist" on public.team_task_checklist
  for all to authenticated using ((select private.is_team_member())) with check ((select private.is_team_member()));

-- Comments: everyone reads and writes; only the author deletes their own.
create policy "team reads comments" on public.team_task_comments
  for select to authenticated using ((select private.is_team_member()));
create policy "team writes comments" on public.team_task_comments
  for insert to authenticated
  with check ((select private.is_team_member()) and author_id = (select private.team_person_id()));
create policy "authors delete comments" on public.team_task_comments
  for delete to authenticated using (author_id = (select private.team_person_id()));

-- History is append-only.
create policy "team reads task events" on public.team_task_events
  for select to authenticated using ((select private.is_team_member()));
create policy "team adds task events" on public.team_task_events
  for insert to authenticated
  with check ((select private.is_team_member()) and actor_id = (select private.team_person_id()));
