-- =============================================================================
-- NIVARA · 006 · Report image storage
-- =============================================================================
-- Private bucket. Objects are addressed as:  <auth.uid()>/<report-uuid>.<ext>
-- The leading folder is the owner's user id, which is what the policies below
-- key off. The app never exposes a raw object URL — it issues short-lived
-- signed URLs from the server instead.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'report-images',
  'report-images',
  false,
  10485760, -- 10 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do nothing;

-- A citizen may upload only into their own folder.
create policy "report images: upload own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'report-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- A citizen may read back only their own uploads.
create policy "report images: read own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'report-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Authority users need the evidence for every incident they triage.
create policy "report images: authority reads all"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'report-images'
    and public.is_authority()
  );

-- Evidence is immutable for citizens. Only an admin can remove an object
-- (for example an accidental upload containing personal information).
create policy "report images: admin deletes"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'report-images'
    and public.is_admin()
  );
