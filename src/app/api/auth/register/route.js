import { NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '../../../../lib/db';
import { hashPassword, createSession } from '../../../../lib/auth';
import { cookies } from 'next/headers';
import { sameOrigin } from '../../../../lib/http';

const schema = z.object({
  username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(80),
});

export async function POST(request) {
  if (!sameOrigin(request)) return NextResponse.json({ ok: false, error: 'Origine refusée.' }, { status: 403 });
  try {
    const body = await request.json();
    const data = schema.parse(body);

    // Check uniqueness
    const existing = await query(
      `SELECT id FROM users WHERE username = $1 OR email = $2`,
      [data.username.toLowerCase(), data.email.toLowerCase()]
    );
    if (existing.rows.length > 0) {
      return NextResponse.json({ error: 'Username or email already taken' }, { status: 409 });
    }

    const passwordHash = await hashPassword(data.password);
    const { rows } = await query(
      `INSERT INTO users (username, email, password_hash, display_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id, username, display_name, avatar_url, role, is_verified`,
      [data.username.toLowerCase(), data.email.toLowerCase(), passwordHash, data.displayName]
    );

    const user = rows[0];
    const { token, expiresAt } = await createSession(
      user.id,
      request.headers.get('user-agent'),
      request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip')
    );

    const cookieStore = await cookies();
    cookieStore.set('sociality_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      expires: expiresAt,
    });

    return NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        avatarUrl: user.avatar_url,
        role: user.role,
        isVerified: user.is_verified,
      },
    });
  } catch (err) {
    if (err.name === 'ZodError') {
      return NextResponse.json({ error: 'Invalid data', details: err.errors }, { status: 400 });
    }
    console.error('Register error:', err);
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 });
  }
}
