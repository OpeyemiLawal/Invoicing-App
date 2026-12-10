-- =============================================================================
-- Milestone 1: Storage for business assets (logo)
-- Private bucket. Files live under "<business_id>/..." and only members of
-- that business can read or write them.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'business-assets',
  'business-assets',
  false,
  2097152, -- 2 MB
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public             = excluded.public,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Business members can read their assets"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'business-assets'
    and (storage.foldername(name))[1] = (select public.current_business_id())::text
  );

create policy "Business members can upload their assets"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'business-assets'
    and (storage.foldername(name))[1] = (select public.current_business_id())::text
  );

create policy "Business members can update their assets"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'business-assets'
    and (storage.foldername(name))[1] = (select public.current_business_id())::text
  )
  with check (
    bucket_id = 'business-assets'
    and (storage.foldername(name))[1] = (select public.current_business_id())::text
  );

create policy "Business members can delete their assets"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'business-assets'
    and (storage.foldername(name))[1] = (select public.current_business_id())::text
  );
