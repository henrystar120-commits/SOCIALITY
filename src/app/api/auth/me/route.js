import { NextResponse } from 'next/server';
import { getSession, publicUser } from '../../../../lib/auth';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ ok: false, user: null }, { status: 401 });
  }
  return NextResponse.json({
    ok: true,
    user: publicUser(session),
  });
}
