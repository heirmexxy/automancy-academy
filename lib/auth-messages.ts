/**
 * What a Supabase Auth error means for the person in front of the form (shared by the browser forms and the server
 * fallback, unit-tested in tests/auth-messages.test.mjs). `kind` drives the UI: "unconfirmed" shows the
 * "send a new confirmation email" button, "exists" sends them to log-in.
 */
export type AuthKind = "unconfirmed" | "rate" | "banned" | "invalid" | "exists" | "weak" | "network" | "service" | "other";
export type AuthExplained = { kind: AuthKind; text: string };

export function explainAuthError(code: string | undefined | null, message: string | undefined | null, ctx: "signin" | "signup", status?: number | null): AuthExplained {
  const c = (code || "").toLowerCase(), m = (message || "").toLowerCase();
  // Supabase timed out or failed (502/503/504 come back with an empty message, shown as "{}"). On sign-up this is
  // almost always the confirmation email failing to send through the SMTP settings.
  if ((status && status >= 500) || m.trim() === "{}" || /error sending|smtp|confirmation email/.test(m) || c === "unexpected_failure")
    return { kind: "service", text: ctx === "signup"
      ? "Your account may have been created, but we couldn't send the confirmation email just now. Wait a minute, then try logging in; if it says your email isn't confirmed, use \"Send a new confirmation email\", or contact support."
      : "The sign-in service didn't respond. Wait a minute and try again." };
  if (c === "email_not_confirmed" || /not confirmed/.test(m))
    return { kind: "unconfirmed", text: "Your password is right, but this email isn't confirmed yet. Click the link in the email we sent (check spam and promotions), or send a new one below." };
  if (c === "over_request_rate_limit" || c === "over_email_send_rate_limit" || /rate limit|too many|429/.test(m))
    return { kind: "rate", text: ctx === "signup" ? "Too many sign-ups at the moment. Wait a few minutes and try again." : "Too many log-in attempts at the moment. Wait a few minutes and try again." };
  if (c === "user_banned" || /banned/.test(m)) return { kind: "banned", text: "This account is suspended. Contact support if you think that's a mistake." };
  if (c === "user_already_exists" || c === "email_exists" || /already registered|already exists/.test(m))
    return { kind: "exists", text: "You already have an account with this email. Log in, or reset your password if you've forgotten it." };
  if (c === "weak_password" || /password should|weak password/.test(m)) return { kind: "weak", text: "That password is too easy to guess. Use at least 8 characters with letters and numbers." };
  if (c === "invalid_credentials" || /invalid login credentials/.test(m))
    return { kind: "invalid", text: "That email and password don't match. Check for typos (or a capital letter your phone added), or reset your password." };
  if (/failed to fetch|network|load failed|timed? ?out/.test(m)) return { kind: "network", text: "We couldn't reach the sign-in service. Check your connection and try again." };
  return { kind: "other", text: message ? `Something went wrong: ${message}` : "Something went wrong. Please try again." };
}
