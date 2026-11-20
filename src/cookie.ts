/** Cookie names the SDK writes: a plain token, so nothing in the name needs escaping. */
const NAME = /^[A-Za-z0-9_-]{1,64}$/;
const ONE_YEAR = 365 * 24 * 60 * 60;

export function validCookieName(name: string): boolean {
  return NAME.test(name);
}

/**
 * Mirrors the anonymous id into a first-party cookie, so the site's own server can attribute what it sends through
 * the server API (orders, sign-ups) to this browser. The SDK itself never reads it, and requests to PushFlow never
 * carry cookies.
 */
export function writeIdCookie(name: string, anonymousId: string): void {
  if (!validCookieName(name) || !anonymousId) return;
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  try {
    document.cookie = `${name}=${encodeURIComponent(anonymousId)}; path=/; max-age=${ONE_YEAR}; samesite=lax${secure}`;
  } catch {
    // cookies disabled (sandboxed iframes)
  }
}
