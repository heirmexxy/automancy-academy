"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { explainAuthError, type AuthExplained } from "@/lib/auth-messages";
import { afterSignIn, reportAuthFailure, signInFallback } from "@/lib/actions/auth";

/**
 * Log-in straight from the browser to Supabase (so Supabase's per-IP limits apply to each person, not to our
 * server), with the server as a fallback when the browser can't reach Supabase.
 */
export function LoginForm({ next, email: email0, unconfirmed: unconfirmed0 }: { next: string; email?: string; unconfirmed?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<AuthExplained | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(unconfirmed0 || "");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") || "").trim().toLowerCase();
    const password = String(f.get("password") || "");
    setBusy(true); setMsg(null); setNotice(null);
    try {
      let explained: AuthExplained | null = null;
      try {
        const { error } = await createClient().auth.signInWithPassword({ email, password });
        if (error) {
          const code = (error as { code?: string }).code || "";
          explained = explainAuthError(code, error.message, "signin", (error as { status?: number }).status);
          if (explained.kind !== "network") void reportAuthFailure(email, code || `http_${(error as { status?: number }).status ?? ""}`, error.message, "signin");
        }
      } catch (err) {
        explained = explainAuthError("", err instanceof Error ? err.message : "network", "signin");
        explained = { ...explained, kind: "network" };
      }
      if (explained?.kind === "network") {
        const r = await signInFallback(email, password, next);   // the server tries instead
        if (r.ok) { window.location.assign(r.next); return; }
        explained = { kind: r.kind, text: r.text };
      }
      if (explained) {
        setMsg(explained);
        if (explained.kind === "unconfirmed") setUnconfirmed(email);
        return;
      }
      const r = await afterSignIn(next);
      window.location.assign(r.next);   // a full load, so every page sees the new session
    } finally { setBusy(false); }
  }

  async function resend() {
    setBusy(true); setNotice(null);
    try {
      const { error } = await createClient().auth.resend({ type: "signup", email: unconfirmed, options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
      if (error && /rate limit|seconds/i.test(error.message)) setMsg({ kind: "rate", text: "A confirmation email was sent a moment ago. Wait a minute before asking for another." });
      else setNotice(`If ${unconfirmed} has an account waiting for confirmation, a new link is on its way. Check spam and promotions too.`);
    } finally { setBusy(false); }
  }

  return (
    <>
      {msg && <p className="alert bad" role="alert">{msg.text}</p>}
      {notice && <p className="alert ok" role="status">{notice}</p>}
      <form onSubmit={onSubmit} className="stack">
        <label className="fld">Email<input name="email" type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required defaultValue={email0 || ""} /></label>
        <label className="fld">Password<input name="password" type="password" autoComplete="current-password" autoCapitalize="none" autoCorrect="off" required minLength={6} /></label>
        <button className="btn" type="submit" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      </form>
      {unconfirmed && (
        <div className="card stack" style={{ gap: 8 }}>
          <p className="note">No email? We can send a new confirmation link to <b>{unconfirmed}</b>.</p>
          <button className="btn alt" type="button" onClick={resend} disabled={busy}>Send a new confirmation email</button>
        </div>
      )}
    </>
  );
}
