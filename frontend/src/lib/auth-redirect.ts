/**
 * Validate internal return paths to prevent open-redirect vulnerabilities
 * and login/register redirect loops.
 */
export function getSafeReturnPath(
  raw: string | null | undefined,
  fallback = "/"
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (trimmed.includes("://")) return fallback;
  if (trimmed.startsWith("/login") || trimmed.startsWith("/register")) {
    return fallback;
  }
  return trimmed;
}

export function buildLoginUrl(returnTo?: string | null): string {
  const safe = getSafeReturnPath(returnTo, "/");
  if (safe === "/") return "/login";
  return `/login?returnTo=${encodeURIComponent(safe)}`;
}

export function buildRegisterUrl(returnTo?: string | null): string {
  const safe = getSafeReturnPath(returnTo, "/");
  if (safe === "/") return "/register";
  return `/register?returnTo=${encodeURIComponent(safe)}`;
}
