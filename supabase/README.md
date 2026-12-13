# Database

Plain SQL migrations, applied in file-name order by `pnpm db:migrate` (records applied files in `schema_migrations`).
Works against Supabase (use the **direct** or **session pooler** connection string) or any Postgres 15+ with PostGIS.

Never edit a migration that has been applied; add a new file.
