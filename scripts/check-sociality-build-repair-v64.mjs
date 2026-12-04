import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const failures = [];
const check = (label, condition) => {
  if (!condition) failures.push(label);
  else console.log(`OK ${label}`);
};

const studio = read("src/app/video-studio-pro.jsx");
const page = read("src/app/page.js");
const health = read("src/app/api/health/feed/route.js");
const v1Check = read("scripts/check-sociality-beta-v1.mjs");

check(
  "Video Studio awaits the actual publication callback",
  /await\s+onPublish\s*\(\s*exportFile\s*,/.test(studio),
);
check(
  "Video Studio validates the server-confirmed post before reporting success",
  studio.includes("!result?.ok || !result?.post?.id"),
);
check(
  "Video Studio exposes a publish callback prop",
  studio.includes("onPublish") && studio.includes("typeof onPublish === \"function\""),
);
check(
  "Main application connects Video Studio to publishStudioVideo",
  page.includes("onPublish={publishStudioVideo}"),
);
check(
  "Feed health endpoint exists and is dynamic Node.js",
  health.includes('export const runtime = "nodejs"') && health.includes('export const dynamic = "force-dynamic"'),
);
check(
  "Feed health endpoint checks missing relations and columns",
  health.includes("findMissingPublicRelations") && health.includes("findMissingPublicColumns") && health.includes("missingRelations") && health.includes("missingColumns"),
);
check(
  "Feed health endpoint is admin-protected",
  health.includes("currentUser(request, client)") && health.includes("isAdmin(user)"),
);
check(
  "Existing V1 build gate still verifies awaited publication",
  v1Check.includes("await onPublish(exportFile"),
);

if (failures.length) {
  console.error(`SOCIALITY_BUILD_REPAIR_V64_CHECK: FAILED (${failures.length})`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("SOCIALITY_BUILD_REPAIR_V64_CHECK: OK — 8/8 checks passed.");
