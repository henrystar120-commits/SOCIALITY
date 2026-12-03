import { S3Client, PutBucketCorsCommand } from "@aws-sdk/client-s3";

const bucket = process.env.NEON_STORAGE_BUCKET || "uploads";
const endpoint = process.env.AWS_ENDPOINT_URL_S3;
const region = process.env.AWS_REGION || "us-east-2";
const origins = String(process.env.SOCIALITY_CORS_ORIGINS || "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

const missing = [
  ["AWS_ACCESS_KEY_ID", process.env.AWS_ACCESS_KEY_ID],
  ["AWS_SECRET_ACCESS_KEY", process.env.AWS_SECRET_ACCESS_KEY],
  ["AWS_ENDPOINT_URL_S3", endpoint],
  ["SOCIALITY_CORS_ORIGINS", origins.length ? "set" : ""],
].filter(([, value]) => !value).map(([name]) => name);

if (missing.length) {
  throw new Error(`Variables manquantes : ${missing.join(", ")}`);
}

for (const origin of origins) {
  if (!/^https?:\/\//i.test(origin) || origin.includes("*")) {
    throw new Error(`Origine invalide : ${origin}. Indique chaque origine exacte, sans joker.`);
  }
  const parsed = new URL(origin);
  if (parsed.origin !== origin.replace(/\/$/, "")) {
    throw new Error(`Origine invalide : ${origin}. Utilise uniquement protocole + hôte, sans chemin.`);
  }
}

const client = new S3Client({
  endpoint,
  region,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

await client.send(new PutBucketCorsCommand({
  Bucket: bucket,
  CORSConfiguration: {
    CORSRules: [{
      AllowedOrigins: origins,
      AllowedMethods: ["GET", "HEAD", "POST", "PUT"],
      AllowedHeaders: ["*"],
      ExposeHeaders: ["ETag", "x-amz-request-id", "x-amz-id-2"],
      MaxAgeSeconds: 3600,
    }],
  },
}));

console.log(`CORS Neon configuré pour le bucket privé « ${bucket} ».`);
console.log(`Origines autorisées : ${origins.join(", ")}`);
