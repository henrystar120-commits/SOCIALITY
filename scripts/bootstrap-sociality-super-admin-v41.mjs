import pg from "pg";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const username = String(process.argv[2] || "").trim().toLowerCase().replace(/^@/, "");
if (!/^[a-z0-9_.]{3,24}$/.test(username)) {
  console.error("Usage : node --env-file=.env.local scripts/bootstrap-sociality-super-admin-v41.mjs <pseudo-existant>");
  process.exit(1);
}
const connectionString = [process.env.DATABASE_URL, process.env.NEON_DATABASE_URL, process.env.POSTGRES_URL]
  .find((value) => typeof value === "string" && value.trim());
if (!connectionString) {
  console.error("DATABASE_URL, NEON_DATABASE_URL ou POSTGRES_URL manque dans l'environnement.");
  process.exit(1);
}

const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000, query_timeout: 20000, statement_timeout: 20000 });
const rl = createInterface({ input, output });
let transactionOpen = false;
try {
  await client.connect();
  const preview = await client.query(
    `SELECT id, username, role FROM public.sociality_users WHERE LOWER(username) = $1 AND status='active' LIMIT 1`, [username],
  );
  const candidate = preview.rows[0];
  if (!candidate) throw new Error("Compte actif introuvable. Crée d'abord le compte personnel fondateur, puis relance le script.");
  console.log(`Compte ciblé : @${candidate.username}`);
  console.log(`Rôle actuel : ${candidate.role || "user"}`);
  console.log("Ce script ne modifie jamais le compte officiel SOCIALITY à moins que ce soit explicitement le pseudo fourni.");
  console.log("Il crée le premier super-administrateur à partir d'un compte actif existant et lui attribue la distinction Fondateur.");
  console.log("Cette opération locale ne peut pas être déclenchée depuis une inscription publique.");

  const typedUsername = await rl.question("Retape exactement le pseudo ciblé : ");
  if (typedUsername.trim().toLowerCase().replace(/^@/, "") !== username) {
    throw new Error("Pseudo de confirmation différent. Aucun changement effectué.");
  }
  const confirmation = await rl.question("Tape exactement INITIALISER-SUPER-ADMIN-SOCIALITY : ");
  if (confirmation.trim() !== "INITIALISER-SUPER-ADMIN-SOCIALITY") {
    throw new Error("Confirmation incorrecte. Aucun changement effectué.");
  }

  await client.query("BEGIN");
  transactionOpen = true;
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", ["sociality:sis:v41:initial-super-admin"]);

  const admins = await client.query(`
    SELECT COUNT(*)::int AS count
      FROM public.sociality_users
     WHERE LOWER(REGEXP_REPLACE(COALESCE(role,''), '[ -]+', '_', 'g')) IN ('admin','super_admin','superadmin')
  `);
  if (Number(admins.rows[0]?.count || 0) > 0) {
    throw new Error("Un administrateur existe déjà. Le bootstrap initial est verrouillé ; utilise le centre d'administration.");
  }

  const targetResult = await client.query(
    `SELECT id, username, role FROM public.sociality_users WHERE LOWER(username) = $1 AND status='active' FOR UPDATE`, [username],
  );
  const target = targetResult.rows[0];
  if (!target) throw new Error("Le compte ciblé n'est plus actif. Aucun changement effectué.");

  await client.query(`UPDATE public.sociality_users SET role='super_admin' WHERE id=$1`, [target.id]);
  await client.query(
    `INSERT INTO public.sociality_user_identity_badges (user_id,badge_key,granted_by,note)
     VALUES ($1,'founder',$1,'Reconnaissance initiale du compte fondateur')
     ON CONFLICT (user_id,badge_key) DO UPDATE SET expires_at=NULL`, [target.id],
  );
  await client.query(
    `INSERT INTO public.sociality_identity_audit (actor_id,target_user_id,action,details)
     VALUES ($1,$1,'bootstrap_owner',$2::jsonb)`,
    [target.id, JSON.stringify({ username, role: "super_admin", badge: "founder" })],
  );
  await client.query("COMMIT");
  transactionOpen = false;
  console.log(`SUCCÈS : @${target.username} est maintenant super-administrateur et porte la distinction Fondateur.`);
  console.log("Le badge Fondateur ne donne pas de droits à lui seul : les permissions viennent du rôle serveur super_admin.");
} catch (error) {
  if (transactionOpen) await client.query("ROLLBACK").catch(() => {});
  console.error("BOOTSTRAP ARRÊTÉ :", error?.message || "erreur inconnue");
  process.exitCode = 1;
} finally {
  rl.close();
  await client.end().catch(() => {});
}
