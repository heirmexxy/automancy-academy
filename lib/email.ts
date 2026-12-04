import "server-only";

export type EmailResult = { ok: boolean; skipped: boolean; status?: number; error?: string; id?: string };

/** Sends an email through Resend. With no RESEND_API_KEY the email is logged instead, so nothing breaks before launch.
 *  Failures are logged with Resend's reason (an unverified domain, a bad key…) so they show in `journalctl -u automancy`. */
export async function sendEmail(to: string, subject: string, html: string): Promise<EmailResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "Automancy Academy <hello@automancy.cc>";
  if (!key) { console.log(`[email:not-sent] no RESEND_API_KEY · to=${to} subject=${subject}`); return { ok: false, skipped: true }; }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html }),
      signal: AbortSignal.timeout(20_000)
    });
    const body = await r.json().catch(() => ({})) as { id?: string; message?: string; name?: string };
    if (!r.ok) {
      const error = body.message || body.name || `HTTP ${r.status}`;
      console.error(`[email:failed] ${r.status} ${error} · from=${from} to=${to} subject=${subject}`);
      return { ok: false, skipped: false, status: r.status, error };
    }
    return { ok: true, skipped: false, status: r.status, id: body.id };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(`[email:failed] ${error} · to=${to} subject=${subject}`);
    return { ok: false, skipped: false, error };
  }
}
