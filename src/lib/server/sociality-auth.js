export {
  COOKIE,
  json,
  db,
  sessionCookie,
  expiredCookie,
  safeUser,
  hashPassword as passwordHash,
  verifyPassword,
  createSession,
} from "./sociality.js";
import { currentUser } from "./sociality.js";

export async function requireUser(request, client) {
  return currentUser(request, client);
}
