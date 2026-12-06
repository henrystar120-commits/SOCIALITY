import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { identityBadgesForUser } from "../src/lib/server/identity-badges.js";

const calls = [];
const client = {
  async query(sql, params) {
    calls.push({ sql, params });
    return {
      rows: [
        { badge_key: "founder" },
        { badge_key: "verified" },
        { badge_key: "not-a-supported-badge" },
        { badge_key: "founder" },
        { badge_key: null },
      ],
    };
  },
};

const badges = await identityBadgesForUser(client, "user-123");
assert.deepEqual(badges, ["founder", "verified"]);
assert.equal(calls.length, 1);
assert.equal(calls[0].params[0], "user-123");
assert.ok(Array.isArray(calls[0].params[1]));
assert.match(calls[0].sql, /user_id::text\s*=\s*\$1::text/i);
assert.match(calls[0].sql, /expires_at\s+IS\s+NULL\s+OR\s+expires_at\s*>\s*NOW\(\)/i);
assert.match(calls[0].sql, /ORDER\s+BY\s+granted_at/i);

const beforeEmptyId = calls.length;
assert.deepEqual(await identityBadgesForUser(client, "  "), []);
assert.equal(calls.length, beforeEmptyId, "an empty account ID must not query the database");

for (const code of ["42P01", "42703"]) {
  const optionalSchemaClient = {
    async query() {
      const error = new Error("Optional identity schema is not ready");
      error.code = code;
      throw error;
    },
  };
  assert.deepEqual(await identityBadgesForUser(optionalSchemaClient, "user-123"), []);
}

const databaseFailure = new Error("connection lost");
await assert.rejects(
  identityBadgesForUser({ async query() { throw databaseFailure; } }, "user-123"),
  (error) => error === databaseFailure,
);
await assert.rejects(identityBadgesForUser({}, "user-123"), TypeError);

const loginRoute = await readFile(new URL("../src/app/api/auth/login/route.js", import.meta.url), "utf8");
assert.match(loginRoute, /from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/lib\/server\/identity-badges\.js["']/);
assert.match(loginRoute, /identityBadgesForUser\(client,\s*user\.id\)/);
assert.match(loginRoute, /safeUser\(\{\s*\.\.\.user,\s*identity_badges:\s*identityBadges\s*\}\)/);

console.log("SOCIALITY IDENTITY BADGES V73: 16/16 checks passed.");
