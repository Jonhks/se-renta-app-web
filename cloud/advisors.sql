-- Delta after private.sql, only for the empty pilot. Run in one transaction.
-- Never modify platform functions or expose internal schemas.
alter function community.actor(boolean) set search_path = pg_catalog, community, pg_temp;
alter function community.notice(uuid,text) set search_path = pg_catalog, community, pg_temp;
alter function community.independent(uuid) set search_path = pg_catalog, community, pg_temp;
alter function community.lock_actor(boolean) set search_path = pg_catalog, community, pg_temp;
alter function community.reassess(uuid) set search_path = pg_catalog, community, pg_temp;
alter function community.invalidate(uuid,uuid,text) set search_path = pg_catalog, community, pg_temp;
alter function community.requester() set search_path = pg_catalog, community, pg_temp;
alter function community.latest_sanction(uuid) set search_path = pg_catalog, community, pg_temp;

do $$
begin
  if not exists (select from pg_constraint where conrelid='community.price_history'::regclass and contype='p') then
    alter table community.price_history add column id bigint generated always as identity primary key;
  end if;
end $$;
create index if not exists coverage_category_fkey_idx on local_services.coverage (category);
create index if not exists credit_history_actor_fkey_idx on community.credit_history (actor);
create index if not exists endorsements_report_fkey_idx on community.endorsements (report);
create index if not exists feedback_sender_fkey_idx on community.feedback (sender);
create index if not exists moderation_cases_reviewer_fkey_idx on community.moderation_cases (reviewer);
create index if not exists moderation_reviewer_fkey_idx on local_services.moderation (reviewer);
create index if not exists price_history_report_fkey_idx on community.price_history (report);
create index if not exists providers_owner_id_fkey_idx on local_services.providers (owner_id);
create index if not exists rental_reports_property_fkey_idx on community.rental_reports (property);
create index if not exists rental_reports_version_fkey_idx on community.rental_reports (version);
create index if not exists reputation_events_reviewer_fkey_idx on community.reputation_events (reviewer);
create index if not exists requests_report_fkey_idx on community.requests (report);
create index if not exists requests_reviewer_fkey_idx on community.requests (reviewer);
create index if not exists reviews_author_fkey_idx on local_services.reviews (author);
create index if not exists revocations_reviewer_fkey_idx on community.revocations (reviewer);
create index if not exists reviews_provider_owner_id_fkey_idx on local_services.reviews (provider, owner_id);
