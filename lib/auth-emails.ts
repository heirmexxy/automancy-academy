import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { SITE_URL } from "@/lib/config";

/**
 * Account emails sent by us (through Resend), not by Supabase's mailer:
 *  - the links open /auth/confirm?token_hash=…, which works in ANY browser (phones open mail links in the mail app);
 *  - nothing depends on Supabase's SMTP settings (whose failures showed up as "{}" on sign-up).
 * Supabase still creates the one-time token (auth.admin.generateLink); we only deliver it.
 */
type LinkKind = "signup" | "magiclink" | "recovery";
const safeNext = (n: string) => (n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") ? n : "/learn");
export const confirmUrl = (tokenHash: string, type: LinkKind, next: string) =>
  `${SITE_URL}/auth/confirm?${new URLSearchParams({ token_hash: tokenHash, type, next: safeNext(next) }).toString()}`;

function layout(title: string, body: string, cta: string, link: string) {
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#111">
  <h2 style="margin:0 0 12px">${title}</h2>${body}
  <p style="margin:24px 0"><a href="${link}" style="background:#ff7a2e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${cta}</a></p>
  <p style="color:#555;font-size:13px">Or copy this link into your browser:<br><span style="word-break:break-all">${link}</span></p>
  <p style="color:#555;font-size:13px">If you didn't ask for this, you can ignore this email.</p>
  <p style="color:#555;font-size:13px">Automancy Academy · automancy.cc</p></div>`;
}

export const hasMailer = () => !!process.env.RESEND_API_KEY;

export async function sendConfirmEmail(email: string, tokenHash: string, type: "signup" | "magiclink", next: string) {
  const link = confirmUrl(tokenHash, type, next);
  return sendEmail(email, "Confirm your email for Automancy Academy",
    layout("Confirm your email", "<p>Welcome to Automancy Academy! Tap the button to confirm your email and open your course.</p>", "Confirm my email", link));
}

/** Password reset by our own email. Returns false when it couldn't be sent (no account, or email failed). */
export async function sendResetEmail(email: string): Promise<{ ok: boolean; reason?: string }> {
  const db = createAdminClient();
  const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email });
  if (error || !data?.properties?.hashed_token) return { ok: false, reason: error?.message || "no such account" };
  const link = confirmUrl(data.properties.hashed_token, "recovery", "/reset-password");
  const r = await sendEmail(email, "Reset your Automancy Academy password",
    layout("Reset your password", "<p>Tap the button to choose a new password. The link works once and expires in an hour.</p>", "Choose a new password", link));
  return r.ok ? { ok: true } : { ok: false, reason: r.error || "email not sent" };
}

/** A fresh confirmation link for an account that hasn't confirmed yet (it also logs them in when opened). */
export async function sendFreshConfirmation(email: string, next: string): Promise<{ ok: boolean; reason?: string }> {
  const db = createAdminClient();
  const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data?.properties?.hashed_token) return { ok: false, reason: error?.message || "no such account" };
  const r = await sendConfirmEmail(email, data.properties.hashed_token, "magiclink", next);
  return r.ok ? { ok: true } : { ok: false, reason: r.error || "email not sent" };
}
