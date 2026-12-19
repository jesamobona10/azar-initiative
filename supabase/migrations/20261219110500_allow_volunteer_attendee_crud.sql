drop policy if exists "Admins can update attendees" on public.event_attendees;
drop policy if exists "Admins can delete attendees" on public.event_attendees;

create policy "Active staff can update attendees"
  on public.event_attendees for update to authenticated
  using ((select public.is_active_staff()))
  with check ((select public.is_active_staff()));

create policy "Active staff can delete attendees"
  on public.event_attendees for delete to authenticated
  using ((select public.is_active_staff()));
