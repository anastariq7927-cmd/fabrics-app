-- Team area, phase 3: shopping list and budgets.

create table public.team_budgets (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(name) between 1 and 80),
  amount      numeric(10, 2) not null check (amount >= 0),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create type public.team_purchase_status as enum ('requested', 'approved', 'bought', 'reimbursed', 'rejected');

create table public.team_purchases (
  id              uuid primary key default gen_random_uuid(),
  item            text not null check (char_length(item) between 1 and 200),
  quantity        numeric(10, 2) not null default 1 check (quantity > 0),
  unit_price      numeric(10, 2) not null default 0 check (unit_price >= 0),
  total           numeric(12, 2) generated always as (round(quantity * unit_price, 2)) stored,
  supplier        text check (char_length(supplier) <= 120),
  url             text check (url is null or (char_length(url) <= 1000 and url ~* '^https?://')),
  notes           text not null default '' check (char_length(notes) <= 2000),
  budget_id       uuid references public.team_budgets (id) on delete set null,
  requested_by    uuid references public.team_people (id) on delete set null default private.team_person_id(),
  status          public.team_purchase_status not null default 'requested',
  decided_by      uuid references public.team_people (id) on delete set null,
  decided_at      timestamptz,
  bought_at       timestamptz,
  reimbursed_at   timestamptz,
  -- Optional links: a task of the kanban, or a fabrication request by its reference (FAB-2026-0012).
  task_id         uuid references public.team_tasks (id) on delete set null,
  fab_reference   text check (char_length(fab_reference) <= 40),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index team_purchases_status_idx on public.team_purchases (status, created_at desc);
create index team_purchases_budget_idx on public.team_purchases (budget_id);
create index team_purchases_task_idx on public.team_purchases (task_id) where task_id is not null;

create trigger team_purchases_touch_updated_at before update on public.team_purchases
  for each row execute function public.touch_updated_at();

-- Status rules, whoever writes: only managers approve, reject, reimburse or reopen a decision;
-- each step records who and when.
create function private.team_purchase_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'requested' and not private.is_team_manager() then
      raise exception 'Only managers create decided purchases' using errcode = 'P0001', hint = 'manager_only';
    end if;
  elsif new.status is distinct from old.status then
    if not private.is_team_manager() and not (old.status = 'approved' and new.status = 'bought') then
      raise exception 'Only managers change this status' using errcode = 'P0001', hint = 'manager_only';
    end if;
  else
    return new;
  end if;

  if new.status in ('approved', 'rejected') then
    new.decided_by := private.team_person_id();
    new.decided_at := now();
  elsif new.status = 'requested' then
    new.decided_by := null;
    new.decided_at := null;
  end if;
  new.bought_at := case when new.status in ('bought', 'reimbursed') then coalesce(new.bought_at, now()) end;
  new.reimbursed_at := case when new.status = 'reimbursed' then coalesce(new.reimbursed_at, now()) end;
  return new;
end;
$$;
create trigger team_purchases_status before insert or update on public.team_purchases
  for each row execute function private.team_purchase_status();

alter table public.team_budgets   enable row level security;
alter table public.team_purchases enable row level security;

create policy "team reads budgets" on public.team_budgets
  for select to authenticated using ((select private.is_team_member()));
create policy "managers manage budgets" on public.team_budgets
  for all to authenticated using ((select private.is_team_manager())) with check ((select private.is_team_manager()));

create policy "team reads purchases" on public.team_purchases
  for select to authenticated using ((select private.is_team_member()));
create policy "team adds purchases" on public.team_purchases
  for insert to authenticated with check ((select private.is_team_member()));
-- A request can be edited by whoever asked for it while it is pending, and by managers anytime;
-- any member may mark an approved purchase as bought (the trigger checks the status change).
create policy "team edits purchases" on public.team_purchases
  for update to authenticated
  using (
    (select private.is_team_manager())
    or (status = 'requested' and requested_by = (select private.team_person_id()))
    or (status = 'approved' and (select private.is_team_member()))
  )
  with check ((select private.is_team_member()));
create policy "team deletes pending purchases" on public.team_purchases
  for delete to authenticated
  using (
    (select private.is_team_manager())
    or (status = 'requested' and requested_by = (select private.team_person_id()))
  );
