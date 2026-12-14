# Private member resources

The private `member-resources` bucket is for shared teaching PDFs, not individual pupil records or confidential class arrangements. Each approved member may be assigned one or more groups in `public.member_resource_groups` by an administrator. Revoking membership deletes all allocations; re-approval does not restore them automatically.

Store a PDF directly inside one of these folders, e.g. `year-5-maths/week-01.pdf`:

- `year-3-english`, `year-3-maths`
- `year-4-english`, `year-4-maths`
- `year-5-english`, `year-5-maths`, `year-5-paper-class`
- `year-6-english`, `year-6-maths`

The bucket accepts PDF uploads up to 20 MiB. Upload through the administrator Storage dashboard, never through a public form. Use non-sensitive descriptive filenames. Do not publish a public link, place the files in Git, or send a secret key to the browser.

The storage policies allow authenticated listing, downloads and the authenticated object-information check for matching allocations, not signed URL creation or client writes. Test the actual Storage API with fictional PDFs before uploading real materials. The SQL assertions verify allocations, grants, bucket settings and policy presence, not file delivery. Do not assume that removing access can recall downloaded or cached copies; Storage caching can delay revocation, so use a short cache-control value where supported. Never use this shared bucket for private family details or lesson schedules.

## Administration

1. Confirm the family is approved in `approved_members`.
2. In the Table Editor, add a row to `member_resource_groups` with their user UUID and each permitted group.
3. To remove a single group, delete that allocation. To revoke all access, remove the approval row (allocations cascade).
4. Keep the bucket private, and use dummy files for integration testing.

The dashboard lists only allocated groups and downloads PDFs using the authenticated Storage API. The client checks current approval and allocations before each download, uses a fresh cache nonce and requests no browser caching. These checks complement, not replace, RLS. Previously downloaded files cannot be recalled; CDN caches may retain responses until expiry. Test direct API denials before uploading real materials.
