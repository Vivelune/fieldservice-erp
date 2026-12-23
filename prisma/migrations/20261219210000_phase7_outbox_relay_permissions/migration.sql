-- The authenticated outbox relay enumerates tenant IDs, then performs
-- tenant-scoped outbox claims with FOR UPDATE SKIP LOCKED. It needs no
-- application access to tenant names or other global tenant attributes.
GRANT SELECT (id)
ON TABLE public.tenants
TO fieldservice_app;
