import { NextResponse } from 'next/server';
import { destroySession } from '../../../../lib/auth';
import { sameOrigin } from '../../../../lib/http';

export async function POST(request) {
  if (!sameOrigin(request)) return NextResponse.json({ ok: false, error: 'Origine refusée.' }, { status: 403 });
  await destroySession();
  return NextResponse.json({ ok: true });
}
