-- Run in the Supabase SQL editor before using the live registration portal.
create type public.staff_role as enum ('admin', 'volunteer');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role public.staff_role not null default 'volunteer',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create sequence public.event_attendees_attendee_number_seq;

create table public.event_attendees (
  id uuid primary key default gen_random_uuid(),
  attendee_number bigint not null default nextval('public.event_attendees_attendee_number_seq'),
  event_date date not null default date '2026-12-19',
  full_name text not null,
  age_or_range text,
  gender text,
  phone text,
  house_address text,
  emergency_contact_name text,
  emergency_contact_phone text,
  accessibility_needs text,
  dietary_requirements text,
  attendance_status text not null default 'registered'
    check (attendance_status in ('registered', 'attended', 'absent')),
  data_storage_consent boolean not null default false
    check (data_storage_consent = true),
  photo_video_consent boolean not null default false,
  interview_audio_consent boolean not null default false,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint event_attendees_attendee_number_key unique (attendee_number)
);

alter sequence public.event_attendees_attendee_number_seq
  owned by public.event_attendees.attendee_number;

create index event_attendees_created_at_idx on public.event_attendees (created_at desc);
create index event_attendees_full_name_idx on public.event_attendees (full_name);

create function public.has_active_role(required_role public.staff_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and active = true
      and role = required_role
  );
$$;

create function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and active = true
  );
$$;

create function public.create_volunteer_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, coalesce(new.email, ''), 'volunteer')
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_volunteer_profile();

alter table public.profiles enable row level security;
alter table public.event_attendees enable row level security;

create policy "Staff can read their own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "Admins can read all profiles"
  on public.profiles for select to authenticated
  using ((select public.has_active_role('admin')));

create policy "Admins can update profiles"
  on public.profiles for update to authenticated
  using ((select public.has_active_role('admin')))
  with check ((select public.has_active_role('admin')));

create policy "Active staff can read attendees"
  on public.event_attendees for select to authenticated
  using ((select public.is_active_staff()));

create policy "Active staff can register attendees"
  on public.event_attendees for insert to authenticated
  with check (
    (select public.is_active_staff())
    and created_by = (select auth.uid())
    and data_storage_consent = true
  );

create policy "Admins can update attendees"
  on public.event_attendees for update to authenticated
  using ((select public.has_active_role('admin')))
  with check ((select public.has_active_role('admin')));

create policy "Admins can delete attendees"
  on public.event_attendees for delete to authenticated
  using ((select public.has_active_role('admin')));

grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.event_attendees to authenticated;
grant usage, select on sequence public.event_attendees_attendee_number_seq to authenticated;
grant execute on function public.has_active_role(public.staff_role) to authenticated;
grant execute on function public.is_active_staff() to authenticated;

-- After your first admin has accepted an invitation, promote that account:
-- update public.profiles set role = 'admin' where email = 'admin@example.com';
