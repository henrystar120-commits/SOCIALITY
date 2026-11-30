---
name: neon
description: Use when building or maintaining SOCIALITY on Neon, choosing Neon backend services, setting up Neon CLI/MCP/skills, linking branches, or coordinating PostgreSQL with Neon Object Storage. Read this before making Neon infrastructure changes.
---

# Neon project workflow

Use the official Neon overview as the source of truth and re-check it when APIs or CLI behavior may have changed: https://neon.com/.well-known/agent-skills/neon/SKILL.md

## Preserve SOCIALITY's existing architecture

- SOCIALITY is a Next.js application deployed on Vercel and uses Neon PostgreSQL.
- Keep Vercel as the application host and keep the existing application route handlers unless a concrete requirement calls for a separate backend.
- Keep the existing identity/session implementation. Do not migrate authentication to Neon Auth unless the user explicitly asks.
- Preserve the existing PostgreSQL driver and schema/migration history. Do not replace a supplied `DATABASE_URL`, ORM, or driver as a setup shortcut.
- Use Neon Object Storage for app-generated media only after confirming the Neon project's region supports it. Do not add R2 or Vercel Blob as an additional provider when Neon Object Storage is the chosen media store.
- Do not add Neon Functions, Data API, AI Gateway, or Realtime unless the app has a concrete requirement for that service. Data API is primarily a compatibility path for an existing PostgREST/Supabase database client.

## Required inspection before changes

1. Inspect `package.json`, `next.config.*`, `neon.ts`, `.neon`, `.env*`, `.gitignore`, existing database utilities, migrations, and any existing MCP configuration.
2. Never print credentials. Report only whether expected variables are present, not their values.
3. Reuse an existing `DATABASE_URL`. For Vercel runtime traffic prefer the pooled URL; use a direct (non-pooler) URL for schema migrations and administrative tasks that need session semantics.
4. Read the target branch and project binding before provisioning. Do not create a second Neon project when an existing project is identified.
5. Before deployment, inspect `neon config plan` and explain the proposed remote changes. Do not run destructive changes against production.
6. Read an existing `neon.ts` before changing it. Merge only the requested service declaration; never replace the file wholesale.
7. Keep `.neon` and env files out of Git. Never commit API keys, database connection strings, AWS-compatible storage credentials, or tokens.

## CLI and authentication

- Prefer the Neon CLI for project inspection and provisioning when it is installed and authenticated.
- Check `neon --version` and `neon skills status` before installing or updating anything.
- Do not launch browser authentication in an unattended environment. Ask the user to finish `neon login` if account authentication is required.
- If the CLI cannot be used, the hosted Neon MCP endpoint is `https://mcp.neon.tech/mcp`. For a project-level Codex configuration use OAuth; never write a Neon API key into a checked-in project file.
- After changing MCP configuration, restart the agent and complete OAuth authorization before claiming the server is connected.

## Relevant child skills

- Existing PostgreSQL, schema, SQL, branch, and migration work: use `neon-postgres`.
- Uploads, avatars, images, videos, and buckets: use `neon-object-storage`.
- Keep each skill's official source linked and check the latest documentation before executing operations.
