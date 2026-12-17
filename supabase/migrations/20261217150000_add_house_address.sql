-- Preserve existing community_area values; they are not necessarily full addresses.
alter table public.event_attendees
  add column if not exists house_address text;
