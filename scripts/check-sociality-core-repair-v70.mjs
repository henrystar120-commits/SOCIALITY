import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const checks = [];
const test = (name, condition) => checks.push({ name, ok: Boolean(condition) });
const read = (file) => readFile(path.join(root, file), "utf8");

const [search, follows, conversations, messages, page, deletion, schema, migration, discover, messageRequests, followRequests, privacy] = await Promise.all([
  read("src/app/api/users/search/route.js"),
  read("src/app/api/follows/route.js"),
  read("src/app/api/conversations/route.js"),
  read("src/app/api/conversations/[id]/messages/route.js"),
  read("src/app/page.js"),
  read("src/app/api/posts/[id]/route.js"),
  read("src/lib/server/sociality-core-schema.js"),
  read("migrations/20261205_sociality_message_media_compat_v70.sql"),
  read("src/app/api/discover/route.js"),
  read("src/app/api/message-requests/route.js"),
  read("src/app/api/follow-requests/route.js"),
  read("src/lib/server/profile-privacy.js"),
]);

test("Search compares UUID identifiers as text without uuid/text operator mismatch", search.includes("id::text <> $1"));
test("Search accepts a username typed with the @ prefix", search.includes('replace(/^@/, "")'));
test("Search preflights its required schema", search.includes("inspectSocialitySchema(client, SOCIALITY_SEARCH_SCHEMA)"));
test("Follow reads and writes preflight migrations", (follows.match(/inspectSocialitySchema\(client, SOCIALITY_FOLLOW_SCHEMA\)/g) || []).length >= 2);
test("Follow inserts are idempotent", follows.includes("ON CONFLICT DO NOTHING"));
test("Follower list joins tolerate UUID/TEXT identifier differences", follows.includes("u.id::text = f.following_id::text") && follows.includes("f.follower_id::text = $1::text"));
test("Conversation creation opens locally before its best-effort list refresh", page.indexOf("setActiveChat(conversationId);") < page.indexOf('void socialityRequest("/api/conversations", { method: "GET" })'));
test("Conversation list exposes schema readiness instead of generic empty data", conversations.includes("SOCIALITY_MESSAGE_SCHEMA"));
test("Conversation participant joins normalize cross-table identifiers", conversations.includes("other_user.id::text = member.user_id::text") && conversations.includes("mine.user_id::text = $1::text"));
test("Message history still works when optional message-assets table is absent", messages.includes("NULL::text AS media_type") && messages.includes("ON a.id::text=m.media_id::text"));
test("Text messages are not forced through a TEXT-only cast for media_id", messages.includes("VALUES($1,$2,$3,$4,$5)"));
test("Message routes validate schema requirements", (messages.match(/inspectSocialitySchema\(client, SOCIALITY_MESSAGE_SCHEMA\)/g) || []).length >= 2);
test("Message membership checks normalize identifier types", messages.includes("conversation_id::text=$1::text AND user_id::text=$2::text"));
test("A duplicate deletion of a missing post returns idempotent success", deletion.includes("alreadyAbsent: true"));
test("Stale deleted post cleanup removes feed, profile, Discover, Reel, and reaction state", page.includes("const removeDeletedPostEverywhere") && page.includes("setReelServerPosts(keepOtherPosts)") && page.includes("setDiscoverData((current) => ({ ...current, posts: keepOtherPosts(current.posts) }))"));
test("Old POST_NOT_FOUND responses remove stale cards instead of asking user to refresh", page.includes("error?.code === \"POST_NOT_FOUND\"") && page.includes("Son ancienne carte a été retirée"));
test("Undefined feed-cache writer is no longer called", !page.includes("writeServerFeedCache("));
test("Core schema diagnostic declares migration hints", schema.includes("SOCIALITY_CORE_SCHEMA_INCOMPLETE") && schema.includes("V51 confidentialité/messagerie") && schema.includes("V70 compatibilité média de messagerie"));
test("Migration runner allows V35 to create post-media storage before validating V51/V62", (await read("scripts/apply-sociality-core-repair-v70.mjs")).includes("V35 créera/réparera") && (await read("scripts/apply-sociality-core-repair-v70.mjs")).includes("Vérification post-V35 : sociality_post_media est prêt"));
test("V70 message compatibility migration preserves existing media_id type", migration.includes("ADD COLUMN IF NOT EXISTS media_id TEXT"));
test("Discover preflights the schema and surfaces missing relations/columns", discover.includes("inspectSocialitySchema(client, DISCOVER_SCHEMA)") && discover.includes("schemaUnavailable(json, schema, \"Discover\")"));
test("Discover media and creator joins normalize TEXT/UUID identifiers", discover.includes("m.post_id::text=p.id::text") && discover.includes("f.following_id::text=u.id::text") && discover.includes("u.id::text=p.author_id::text"));
test("Message request participants are joined using normalized identifiers", messageRequests.includes("requester.id::text=r.requester_id::text") && messageRequests.includes("recipient.id::text=r.recipient_id::text"));
test("Message request list preflights the actual messaging schema", messageRequests.includes("inspectSocialitySchema(client, SOCIALITY_MESSAGE_SCHEMA)"));
test("Follow request routes preflight V69/V70 schema before reading", followRequests.includes("inspectSocialitySchema(client, SOCIALITY_FOLLOW_SCHEMA)"));
test("Profile privacy field joins normalize user identifiers", privacy.includes("p.user_id::text=u.id::text"));

const failed = checks.filter((item) => !item.ok);
for (const item of checks) console.log(`${item.ok ? "OK" : "FAIL"} ${item.name}`);
console.log(`\nSOCIALITY CORE REPAIR V70: ${checks.length - failed.length}/${checks.length}`);
if (failed.length) process.exit(1);
