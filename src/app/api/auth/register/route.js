import {
  db,
  json,
  hashPassword,
  createSession,
  sessionCookie,
  safeUser,
} from "../../../../lib/server/sociality.js";

export const dynamic = "force-dynamic";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[a-z0-9_.]{3,24}$/;

function logRegistrationFailure(error, stage) {
  const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
  console.error("SOCIALITY_REGISTER_FAILED", {
    stage,
    code,
    column: error?.column || null,
    constraint: error?.constraint || null,
    table: error?.table || null,
    message: String(error?.message || error || "Unknown error").slice(0, 350),
  });
  return {
    stage,
    code,
    column: error?.column || null,
    constraint: error?.constraint || null,
  };
}

function registrationError(error, stage) {
  if (error?.code === "23502" && String(error?.column || "").toLowerCase() === "email") {
    return {
      status: 503,
      error: "La base de données impose encore une adresse e-mail. La migration SOCIALITY_OPTIONAL_EMAIL_MIGRATION.sql est nécessaire.",
    };
  }
  if (error?.code === "42P01") {
    return { status: 503, error: "Une table nécessaire à l'inscription est absente de la base Sociality." };
  }
  if (error?.code === "42703") {
    return { status: 503, error: "Une colonne nécessaire à l'inscription est absente de la base Sociality." };
  }
  if (error?.code === "23503") {
    return { status: 503, error: "La relation entre le compte et sa session est incorrecte dans la base Sociality." };
  }
  if (error?.code?.startsWith?.("08") || error?.code === "57P01") {
    return { status: 503, error: "La connexion à la base de données Sociality a échoué. Réessaie dans quelques instants." };
  }
  if (error?.code === "42501") {
    return { status: 503, error: "La base de données refuse une opération nécessaire à l'inscription." };
  }
  return {
    status: 503,
    error: "Inscription momentanément indisponible. Le diagnostic précise maintenant l'étape qui bloque.",
  };
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Données d'inscription invalides." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Données d'inscription invalides." }, 400);
  }

  const rawEmail = body.email ?? body.emailAddress ?? body.mail ?? "";
  if (rawEmail !== "" && rawEmail !== null && typeof rawEmail !== "string") {
    return json({ ok: false, error: "Adresse e-mail invalide." }, 400);
  }
  const emailText = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  const email = emailText || null;

  const username = String(body.username ?? body.pseudo ?? "").trim().toLowerCase();
  const displayName = String(body.displayName ?? body.fullName ?? body.name ?? "").trim();
  const password = typeof body.password === "string" ? body.password : "";

  // Email is deliberately optional. If supplied, it must be valid.
  if (email && (!EMAIL_PATTERN.test(email) || email.length > 254)) {
    return json({ ok: false, error: "Adresse e-mail invalide." }, 400);
  }
  if (!USERNAME_PATTERN.test(username)) {
    return json({
      ok: false,
      error: "Pseudo invalide : 3 à 24 caractères (lettres minuscules, chiffres, _ ou .).",
    }, 400);
  }
  if (displayName.length < 2 || displayName.length > 60) {
    return json({ ok: false, error: "Le nom doit contenir entre 2 et 60 caractères." }, 400);
  }
  if (password.length < 10 || password.length > 128) {
    return json({ ok: false, error: "Le mot de passe doit contenir entre 10 et 128 caractères." }, 400);
  }

  let stage = "password-hash";
  try {
    const passwordHash = await hashPassword(password);

    stage = "database-connect";
    return await db(async (client) => {
      let transactionOpen = false;
      try {
        stage = "transaction-begin";
        await client.query("BEGIN");
        transactionOpen = true;

        // Lock the username, and lock the email only when one was supplied.
        stage = "duplicate-locks";
        const lockKeys = [`sociality:username:${username}`];
        if (email) lockKeys.push(`sociality:email:${email}`);
        lockKeys.sort();
        for (const lockKey of lockKeys) {
          await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [lockKey]);
        }

        stage = "duplicate-check";
        const duplicates = await client.query(
          `SELECT
             EXISTS (
               SELECT 1 FROM sociality_users WHERE LOWER(username) = $1
             ) AS username_taken,
             CASE WHEN $2::text IS NULL THEN FALSE ELSE EXISTS (
               SELECT 1 FROM sociality_users WHERE LOWER(email) = $2
             ) END AS email_taken`,
          [username, email],
        );

        if (duplicates.rows[0]?.username_taken || duplicates.rows[0]?.email_taken) {
          await client.query("ROLLBACK");
          transactionOpen = false;
          return json({
            ok: false,
            error: duplicates.rows[0]?.username_taken
              ? "Ce pseudo est déjà utilisé. Choisis-en un autre."
              : "Cette adresse e-mail est déjà associée à un compte.",
          }, 409);
        }

        stage = "insert-user";
        const inserted = await client.query(
          `INSERT INTO sociality_users
             (id, email, username, display_name, password_hash, role, status)
           VALUES ($1, $2, $3, $4, $5, 'user', 'active')
           RETURNING id, email, username, display_name, avatar_url, bio,
                     role, status, created_at`,
          [crypto.randomUUID(), email, username, displayName, passwordHash],
        );

        if (!inserted.rows[0]) {
          throw new Error("User insert returned no row");
        }

        stage = "create-session";
        const token = await createSession(client, inserted.rows[0].id);

        stage = "transaction-commit";
        await client.query("COMMIT");
        transactionOpen = false;

        return json(
          { ok: true, user: safeUser(inserted.rows[0]) },
          201,
          { "Set-Cookie": sessionCookie(token) },
        );
      } catch (error) {
        if (transactionOpen) {
          try {
            await client.query("ROLLBACK");
          } catch (rollbackError) {
            console.error("SOCIALITY_REGISTER_ROLLBACK_FAILED", {
              code: rollbackError?.code || "UNKNOWN",
              message: String(rollbackError?.message || rollbackError).slice(0, 250),
            });
          }
        }
        throw error;
      }
    });
  } catch (error) {
    if (error?.code === "23505") {
      const constraint = String(error?.constraint || "").toLowerCase();
      return json({
        ok: false,
        error: constraint.includes("email") && email
          ? "Cette adresse e-mail est déjà utilisée."
          : "Ce pseudo est déjà utilisé.",
      }, 409);
    }

    const diagnostic = logRegistrationFailure(error, stage);
    const failure = registrationError(error, stage);
    return json({
      ok: false,
      error: failure.error,
      diagnostic,
    }, failure.status);
  }
}
