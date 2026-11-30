# SOCIALITY — Neon agent setup

This project contains project-scoped Neon guidance for Codex and a project-scoped Neon MCP endpoint configuration.

## Installed project skills

- `.agents/skills/neon/SKILL.md` — project-level Neon overview and safe-change policy.
- `.agents/skills/neon-postgres/SKILL.md` — existing PostgreSQL connection, schema, migrations, and branching.
- `.agents/skills/neon-object-storage/SKILL.md` — Neon Object Storage for user media.

These are focused project-local skill files based on the official Neon guidance. Their upstream source links are in each skill. They were added manually because the Neon CLI installation could not complete in this execution environment.

## MCP

`.codex/config.toml` registers the hosted Neon MCP server at `https://mcp.neon.tech/mcp` using OAuth. It contains no API key. In Codex, open this repository as a trusted project, restart/reload Codex if needed, then authorize Neon when prompted. If it does not prompt, run `codex mcp login neon` and complete the OAuth flow.

This project-level Codex configuration does not automatically connect the Neon app inside ChatGPT. For ChatGPT itself, Neon documents this UI flow: Settings → Plugins → Browse directory → search `Neon` → Install plugin → sign in and choose read-only or full access.

## Not run / not changed

- Neon CLI was not installed: `npm install -g neon@latest` timed out; `neon` remained unavailable.
- No `NEON_API_KEY` or `DATABASE_URL` was present in this execution environment. No browser sign-in was launched.
- No `neon init`, `neon link`, `neon deploy`, SQL migration, or remote bucket operation was run.
- Existing `package.json`, `package-lock.json`, `.gitignore`, `AGENTS.md`, `next.config.mjs`, `cloudflare.config.ts`, and application files were left unchanged.
- No `.env`, `.env.local`, `.neon`, or `neon.ts` was created or modified.
