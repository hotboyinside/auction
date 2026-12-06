\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(284735892);
CREATE TABLE IF NOT EXISTS public.schema_migrations (
    name text PRIMARY KEY,
    sha256 text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
SELECT EXISTS (SELECT FROM public.schema_migrations WHERE name = :'name') AS already_applied,
       EXISTS (SELECT FROM public.schema_migrations WHERE name = :'name' AND sha256 = :'sha256') AS unchanged
\gset
\if :already_applied
    \if :unchanged
        \echo Already applied :name
    \else
        \echo Applied migration changed :name
        SELECT 1 / 0;
    \endif
\else
    \ir :migration
    INSERT INTO public.schema_migrations(name, sha256) VALUES (:'name', :'sha256');
\endif
COMMIT;
