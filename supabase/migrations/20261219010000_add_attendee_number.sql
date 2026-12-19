begin;

lock table public.event_attendees in access exclusive mode;

create sequence if not exists public.event_attendees_attendee_number_seq;

alter table public.event_attendees
  add column if not exists attendee_number bigint;

with numbered as (
  select
    id,
    row_number() over (order by created_at, id)
      + (select coalesce(max(attendee_number), 0) from public.event_attendees) as next_number
  from public.event_attendees
  where attendee_number is null
)
update public.event_attendees as attendees
set attendee_number = numbered.next_number
from numbered
where attendees.id = numbered.id;

select setval(
  'public.event_attendees_attendee_number_seq',
  coalesce(max(attendee_number), 1),
  max(attendee_number) is not null
)
from public.event_attendees;

alter sequence public.event_attendees_attendee_number_seq
  owned by public.event_attendees.attendee_number;

alter table public.event_attendees
  alter column attendee_number
    set default nextval('public.event_attendees_attendee_number_seq'),
  alter column attendee_number set not null;

create unique index if not exists event_attendees_attendee_number_key
  on public.event_attendees (attendee_number);

grant usage, select on sequence public.event_attendees_attendee_number_seq to authenticated;

commit;
