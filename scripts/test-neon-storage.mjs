import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";

const required = [
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_ENDPOINT_URL_S3",
  "AWS_REGION"
];

for (const name of required) {
  if (!process.env[name]) {
    throw new Error(`Variable manquante : ${name}`);
  }
}

const files = new Files({
  adapter: neon({
    bucket: "uploads"
  })
});

const key = `diagnostics/sociality-test-${Date.now()}.txt`;

const original = [
  "SOCIALITY NEON OBJECT STORAGE",
  "Upload réussi.",
  `Date : ${new Date().toISOString()}`,
  "Projet : SOCIALITY",
  "Bucket : uploads",
  "Region : aws-us-east-2"
].join("\n") + "\n";

async function main() {

  console.log("\n1. ENVOI DU FICHIER");

  const uploaded = await files.upload(key, original, {
    contentType: "text/plain"
  });

  console.log("UPLOAD : OK");
  console.log("Clé :", uploaded.key);
  console.log("Taille :", uploaded.size, "octets");

  console.log("\n2. LISTE DU BUCKET");

  const listing = await files.list({
    prefix: "diagnostics/"
  });

  const found = listing.items.find(item => item.key === key);

  if (!found) {
    throw new Error("Le fichier n'existe pas dans la liste.");
  }

  console.log("LIST : OK");
  console.log("Fichier retrouvé :", found.key);

  console.log("\n3. RÉCUPÉRATION DU FICHIER");

  const downloaded = await files.download(key);
  const recovered = await downloaded.text();

  if (recovered !== original) {
    throw new Error("Le contenu récupéré ne correspond pas à l'original.");
  }

  console.log("DOWNLOAD : OK");
  console.log("CONTENU IDENTIQUE : OUI");

  console.log("\n========== CONTENU RÉCUPÉRÉ ==========\n");
  console.log(recovered);

  console.log("======================================");
  console.log("\nTOUS LES TESTS SONT RÉUSSIS !");
}

main().catch(error => {
  console.error("\nÉCHEC DU TEST :", error.message);
  process.exitCode = 1;
});
