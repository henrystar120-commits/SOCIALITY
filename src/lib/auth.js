import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { query } from './db';
import crypto from 'crypto';

function jwtSecret() {
  const value = process.env.JWT_SECRET || (process.env.NODE_ENV !== 'production' ? 'local-development-only-secret-change-this-before-deploying' : '');
  if (!value || value.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters.');
  return new TextEncoder().encode(value);
}
const SESSION_DURATION = 60 * 60 * 24 * 30; // 30 days

export async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId, userAgent = null, ip = null) {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DURATION * 1000);

  await query(
    `INSERT INTO sessions (user_id, token_hash, user_agent, ip_address, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tokenHash, userAgent, ip, expiresAt]
  );

  const jwt = await new SignJWT({ sub: userId, sid: tokenHash })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION}s`)
    .sign(jwtSecret());

  return { token: jwt, expiresAt };
}

export async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get('sociality_session')?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, jwtSecret());
    const tokenHash = payload.sid;
    const userId = payload.sub;

    const { rows } = await query(
      `SELECT s.id, s.expires_at, u.id as user_id, u.username, u.display_name,
              u.avatar_url, u.role, u.status, u.is_verified, u.is_private
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.user_id = $2 AND s.expires_at > NOW()
         AND u.status = 'active'`,
      [tokenHash, userId]
    );

    if (rows.length === 0) return null;
    return rows[0];
  } catch {
    return null;
  }
}

export async function requireAuth() {
  const session = await getSession();
  if (!session) {
    throw new Error('UNAUTHORIZED');
  }
  return session;
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get('sociality_session')?.value;
  if (token) {
    try {
      const { payload } = await jwtVerify(token, jwtSecret());
      await query(`DELETE FROM sessions WHERE token_hash = $1`, [payload.sid]);
    } catch {}
  }
  cookieStore.delete('sociality_session');
}

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.user_id || row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    isVerified: row.is_verified,
    isPrivate: row.is_private,
    role: row.role,
  };
}
