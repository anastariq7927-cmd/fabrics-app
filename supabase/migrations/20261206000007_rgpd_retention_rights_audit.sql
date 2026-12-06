-- GDPR: retention periods (art. 5.1.e), data subject rights (art. 15-21), read audit trail and
-- mandatory MFA for the staff (art. 32). See docs/AUDIT-RGPD-SECURITE.md, items R2, R3, S3, S12.

-- ---------------------------------------------------------------------------------------------
-- Retention bookkeeping on fabrication requests
-- ---------------------------------------------------------------------------------------------

alter table public.fab_requests
  add column closed_at       timestamptz,  -- when the request reached delivered/rejected (or was abandoned)
  add column file_purged_at  timestamptz,  -- when the design file was deleted from Storage
  add column anonymized_at   timestamptz;  -- when the requester's identity was erased

-- Requests already closed before this migration: best known closing date.
update public.fab_requests set closed_at = updated_at where status in ('delivered', 'rejected');

create function private.fab_requests_track_closure() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status in ('delivered', 'rejected') then
    if old.status is distinct from new.status or new.closed_at is null then
      new.closed_at := coalesce(new.closed_at, now());
    end if;
  elsif old.status in ('delivered', 'rejected') then
    -- Reopened by the staff: the retention clock stops until it closes again.
    new.closed_at := null;
  end if;
  return new;
end;
$$;

create trigger fab_requests_track_closure before update of status on public.fab_requests
  for each row execute function private.fab_requests_track_closure();

create index fab_requests_closed_idx on public.fab_requests (closed_at) where closed_at is not null;
create index contact_messages_email_idx on public.contact_messages (lower(email));
create index fab_requests_email_idx on public.fab_requests (lower(email));

-- ---------------------------------------------------------------------------------------------
-- Right to erasure: the staff can delete messages and uploaded files (requests already could).
-- ---------------------------------------------------------------------------------------------

create policy "admins delete messages" on public.contact_messages
  for delete to authenticated using ((select private.is_admin()));

create policy "admins delete fab files" on storage.objects
  for delete to authenticated using (bucket_id = 'fab-files' and (select private.is_admin()));

-- ---------------------------------------------------------------------------------------------
-- Read audit trail: who looked at or exported whose personal data.
-- ---------------------------------------------------------------------------------------------

create table public.admin_access_log (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid not null default auth.uid(),
  actor_email  text,
  action       text not null check (action in (
                 'view_request', 'delete_request', 'delete_message', 'export_subject', 'erase_subject')),
  subject      text not null check (char_length(subject) <= 254),  -- request id or e-mail address
  created_at   timestamptz not null default now()
);
create index admin_access_log_created_idx on public.admin_access_log (created_at desc);

alter table public.admin_access_log enable row level security;

-- Append-only for the staff: no update/delete policy, entries expire through the purge below.
create policy "admins append access log" on public.admin_access_log
  for insert to authenticated with check ((select private.is_admin()) and actor_id = (select auth.uid()));
create policy "admins read access log" on public.admin_access_log
  for select to authenticated using ((select private.is_admin()));

-- ---------------------------------------------------------------------------------------------
-- Mandatory MFA: admin rights only with a session verified by a second factor (AAL2).
-- ---------------------------------------------------------------------------------------------

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
     and coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2';
$$;

-- ---------------------------------------------------------------------------------------------
-- Purge of expired personal data. Run daily by the fabrication service (service role only).
-- Design files are removed by the service through the Storage API, not here.
--
--   contact messages ............ deleted 3 years after they were received
--   fabrication requests ........ identity erased 3 years after closure
--   request without activity .... considered closed (abandoned) after 1 year
--   admin access log ............ deleted after 1 year
-- ---------------------------------------------------------------------------------------------

create function public.purge_expired_personal_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n_messages   integer;
  n_abandoned  integer;
  n_anonymized integer;
  n_log        integer;
begin
  delete from public.contact_messages where created_at < now() - interval '3 years';
  get diagnostics n_messages = row_count;

  update public.fab_requests
     set closed_at = updated_at
   where closed_at is null and updated_at < now() - interval '1 year';
  get diagnostics n_abandoned = row_count;

  with expired as (
    update public.fab_requests
       set name = 'Anonyme',
           email = 'anonyme@invalid',
           phone = null,
           organization = null,
           notes = null,
           profile_other = null,
           frame_other = null,
           association_name = null,
           service_other = null,
           staff_notes = null,
           payment_url = null,
           -- A fresh random token: the old tracking link stops working.
           tracking_token = encode(extensions.gen_random_bytes(24), 'hex'),
           anonymized_at = now()
     where anonymized_at is null and closed_at < now() - interval '3 years'
    returning id
  ), events as (
    update public.fab_request_events e
       set message = null, actor = null
      from expired
     where e.request_id = expired.id
    returning e.id
  )
  select count(*) into n_anonymized from expired;

  delete from public.admin_access_log where created_at < now() - interval '1 year';
  get diagnostics n_log = row_count;

  return jsonb_build_object(
    'messages_deleted', n_messages,
    'requests_abandoned', n_abandoned,
    'requests_anonymized', n_anonymized,
    'access_log_deleted', n_log
  );
end;
$$;

revoke all on function public.purge_expired_personal_data() from public, anon, authenticated;
grant execute on function public.purge_expired_personal_data() to service_role;
