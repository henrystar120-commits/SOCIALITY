import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const files = [
  "src/lib/server/sociality-media.js",
  "src/lib/server/sociality.js",
  "src/app/api/health/route.js",
  "next.config.mjs",
];
let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failed = true;
    console.error(`ÉCHEC syntaxe: ${file}\n${result.stderr || result.stdout}`);
  } else {
    console.log(`OK syntaxe: ${file}`);
  }
}
const [media, server, health, config] = await Promise.all(files.map((file) => readFile(file, "utf8")));
const assertions = [
  ["aucun import cloudflare:workers dans l'adaptateur média", !media.includes("cloudflare:workers")],
  ["aucun import cloudflare:workers dans le helper Neon", !server.includes("cloudflare:workers")],
  ["aucun import cloudflare:workers dans la route health", !health.includes("cloudflare:workers")],
  ["API R2 SigV4 Node présente", media.includes("AWS4-HMAC-SHA256") && media.includes("r2.cloudflarestorage.com")],
  ["interfaces de stockage attendues conservées", ["putMediaObject", "getMediaObject", "deleteMediaObject", "probeMediaBucket", "readMediaRow"].every((name) => media.includes(name))],
  ["connexion Neon via les variables Node présentes", server.includes("process.env[name]") && server.includes("DATABASE_URL_NOT_CONFIGURED")],
  ["route health utilise le helper partagé", health.includes('from "../../../lib/server/sociality.js"')],
  ["export statique désactivé", !/output\s*:\s*["']export["']/.test(config)],
];
for (const [label, passed] of assertions) {
  console.log(`${passed ? "OK" : "ÉCHEC"}: ${label}`);
  if (!passed) failed = true;
}
if (failed) process.exitCode = 1;
