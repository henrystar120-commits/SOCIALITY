import { NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '../../../../lib/db';
import { verifyPassword, createSession } from '../../../../lib/auth';
import { cookies } from 'next/headers';
import { sameOrigin } from '../../../../lib/http';

const schema = z.object({
  login: z.string().min(1), // username or email
  password: z.string().min(1),
});

export async function POST(request) {
  if (!sameOrigin(request)) return NextResponse.json({ ok: false, error: 'Origine refusée.' }, { status: 403 });
  try {
    const body = await request.json();
    const data = schema.parse(body);

    const { rows } = await query(
      `SELECT id, username, email, password_hash, display_name, avatar_url, role, is_verified, status
       FROM users WHERE username = $1 OR email = $1`,
      [data.login.toLowerCase()]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const user = rows[0];
    if (user.status !== 'active') {
      return NextResponse.json({ error: 'Account suspended' }, { status: 403 });
    }

    const valid = await verifyPassword(data.password, user.password_hash);
    if (!valid) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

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

    // Update last seen
    await query(`UPDATE users SET last_seen_at = NOW() WHERE id = $1`, [user.id]);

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
      return NextResponse.json({ error: 'Invalid data' }, { status: 400 });
    }
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Login failed' }, { status: 500 });
  }
}
