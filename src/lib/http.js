export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  try {
    if (origin) return new URL(origin).origin === new URL(request.url).origin;
    if (referer) return new URL(referer).origin === new URL(request.url).origin;
    // Some same-origin clients omit both headers. SameSite=Lax cookies provide
    // an additional browser-side CSRF barrier for those requests.
    return true;
  } catch {
    return false;
  }
}
