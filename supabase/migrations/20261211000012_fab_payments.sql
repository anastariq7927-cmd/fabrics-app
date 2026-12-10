-- Online payment of fabrication quotes through the HelloAsso Checkout API.
-- One row per payment attempt (each click on "Pay" opens a new HelloAsso checkout, whose link
-- only lives 15 minutes). The fabrication service writes these rows with the service role;
-- a payment only becomes "paid" after the service has re-read it from the HelloAsso API.

create type public.fab_payment_status as enum ('pending', 'paid', 'expired');

create table public.fab_payments (
  id                  uuid primary key default gen_random_uuid(),
  request_id          uuid not null references public.fab_requests (id) on delete cascade,
  provider            text not null default 'helloasso' check (provider = 'helloasso'),
  environment         text not null check (environment in ('sandbox', 'production')),
  -- Amount asked for, in cents: the quote total when the checkout was created.
  amount_cents        integer not null check (amount_cents > 0),
  checkout_intent_id  bigint unique,
  status              public.fab_payment_status not null default 'pending',
  -- Filled from the HelloAsso order once paid.
  order_id            bigint,
  paid_cents          integer,
  paid_at             timestamptz,
  last_checked_at     timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index fab_payments_request_idx on public.fab_payments (request_id, created_at desc);
create index fab_payments_pending_idx on public.fab_payments (created_at) where status = 'pending';

create trigger fab_payments_touch_updated_at before update on public.fab_payments
  for each row execute function public.touch_updated_at();

alter table public.fab_payments enable row level security;

-- Staff read them in the back office; nobody writes them except the service (service role).
create policy "admins read fab payments" on public.fab_payments
  for select to authenticated using ((select private.is_admin()));
