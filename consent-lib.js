// Pure helpers of the consent page (tested with node --test).

/** The authorization request id from the page address. */
export function authorizationId(href) {
  const id = new URL(href).searchParams.get("authorization_id");
  return id && /^[A-Za-z0-9_-]{6,128}$/.test(id) ? id : null;
}

/** Where the sign-in email link brings the user back (same request, no code). */
export function returnUrl(href, id) {
  const u = new URL(href);
  return `${u.origin}${u.pathname}?authorization_id=${encodeURIComponent(id)}`;
}

/** Host of the app the user is sending access to, shown on the consent screen. */
export function redirectHost(uri) {
  try {
    return new URL(uri).host;
  } catch {
    return "unknown";
  }
}

/** True when Claude's own callback is the destination. */
export function isClaude(uri) {
  const host = redirectHost(uri);
  return host === "claude.ai" || host === "claude.com";
}

export function looksLikeEmail(s) {
  return /^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(String(s).trim());
}

/**
 * The one-time token of a sign-in link pasted from the email, or null. Only links of our own
 * project count. Those asked for by the app (`pkce_…`) can only be finished in the app.
 */
export function tokenFromLink(text, supabaseUrl) {
  try {
    let u = new URL(String(text).trim());
    // Some mail apps copy a redirect that wraps the real address.
    if (/^(www\.)?google\.[a-z.]+$/.test(u.hostname) && u.pathname === "/url") {
      u = new URL(u.searchParams.get("q") ?? u.searchParams.get("url"));
    }
    if (u.origin !== new URL(supabaseUrl).origin || u.pathname !== "/auth/v1/verify") return null;
    const token = u.searchParams.get("token");
    return token && /^[A-Fa-f0-9]{20,128}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

/** Supabase's sign-in errors in plain words. */
export function friendlyError(error) {
  switch (error?.code) {
    case "invalid_credentials":
      return "Wrong email or password. Use the same ones as in the Meeting Library app.";
    case "over_email_send_rate_limit":
      return "No more emails can be sent for now (about 2 per hour). Use your password, or try again in an hour.";
    case "otp_expired":
      return "That link was already used or has expired. Ask for a new one, or use your password.";
    default:
      return `Sign-in failed: ${error?.message || "unknown error"}`;
  }
}
