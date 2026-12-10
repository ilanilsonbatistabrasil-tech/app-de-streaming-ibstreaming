-- IBSTREAMING: allow the trusted server-side catalog metadata route to read
-- editorial metadata after it has validated the authenticated profile's catalog.
-- This grants SELECT only; it does not expose the table to anon or change RLS.
grant select on table public.title_catalog_metadata to service_role;
