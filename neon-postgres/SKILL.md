---
name: neon-postgres
description: Use when working with SOCIALITY's existing Neon DATABASE_URL, PostgreSQL schema, SQL, migrations, query performance, connection pooling, branch workflows, or database inspection.
---

# Neon PostgreSQL for SOCIALITY

Official upstream skill: https://github.com/neondatabase/agent-skills/blob/main/skills/neon-postgres/SKILL.md
Official Neon documentation index: https://neon.com/docs/llms.txt

## Preserve existing database wiring

- If `DATABASE_URL` is already supplied by the project or deployment, use it. Do not create another project or silently replace the connection string.
- Keep the existing `pg` driver and current server database helper unless a verified incompatibility requires a targeted change.
- On Vercel Node.js runtime, preserve the existing `node-postgres` (`pg`) integration. For serverless web traffic prefer the pooled connection string (`-pooler` host); for schema migrations use the direct connection string.
- Inspect existing `.env`, `.env.local`, `neon.ts`, `.neon`, schema files, migration history, and package scripts before editing. Do not overwrite existing environment values.
- Never echo, commit, or include connection strings in logs, diffs, ZIPs, or support reports.

## Schema and migrations

- Manage schema changes as versioned SQL/code in the repository; avoid undocumented one-off production SQL.
- Test migrations against a Neon branch derived from production before applying them to production.
- Prefer additive, idempotent migrations where practical. Preserve existing identifiers, data, constraints, and role semantics.
- Use a direct (non-pooled) connection for migrations. Confirm target project, branch, and database before execution.
- Review the migration plan and expected affected objects before applying. Never run `DROP`, `TRUNCATE`, destructive resets, or table recreation unless explicitly authorized and backed up.

## Branching and connection hygiene

- Neon branches are isolated copy-on-write environments. Use a feature/test branch for risky schema changes.
- Do not create a second Neon project if SOCIALITY's existing project is already supplied or linked.
- Use small, bounded queries and avoid `SELECT *` for high-volume feed/media paths.
- Do not assume schema state from a migration filename: inspect the live schema and migration registry when authenticated access exists.
