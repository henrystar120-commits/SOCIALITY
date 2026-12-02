import { configureMediaBucketCors } from "../src/lib/server/sociality-media.js";

const fallbackOrigins = [
  "https://sociality-drab.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];
const origins = (process.env.SOCIALITY_UPLOAD_ORIGINS || fallbackOrigins.join(","))
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

try {
  const result = await configureMediaBucketCors(origins);
  console.log("SOCIALITY_NEON_CORS: OK");
  console.log(`Bucket : ${result.bucket}`);
  console.log("Origines autorisées :");
  result.origins.forEach((origin) => console.log(`- ${origin}`));
  console.log("Méthode navigateur : PUT direct vers Neon Object Storage");
} catch (error) {
  console.error("SOCIALITY_NEON_CORS: FAILED");
  console.error(error?.message || "Configuration CORS impossible.");
  process.exitCode = 1;
}
