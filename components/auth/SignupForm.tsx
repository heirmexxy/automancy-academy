"use client";
import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { explainAuthError, type AuthExplained } from "@/lib/auth-messages";
import { afterSignIn, registerAccount, reportAuthFailure, signInFallback } from "@/lib/actions/auth";

/**
 * Sign-up: the server creates the account and sends our own confirmation email (a link that works in any browser).
 * When no confirmation is needed, the browser logs straight in (so Supabase's per-IP limit is per person).
 */
export function SignupForm({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<AuthExplained | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") || "").trim().toLowerCase();
    const password = String(form.get("password") || "");
    const full_name = String(form.get("full_name") || "").trim().slice(0, 80);
    if (form.get("terms") !== "on") { setMsg({ kind: "other", text: "Please accept the terms and privacy policy to create an account." }); return; }
    if (password.length < 8) { setMsg({ kind: "weak", text: "Use a password of at least 8 characters." }); return; }
    setBusy(true); setMsg(null);
    const toLogin = (q: Record<string, string>) => window.location.assign(`/login?${new URLSearchParams({ email, next, ...q }).toString()}`);
    try {
      const r = await registerAccount({ full_name, email, password, marketing: form.get("marketing") === "on", next });
      if (!r.ok) {
        if (r.kind === "exists") { toLogin({ notice: r.text }); return; }
        setMsg({ kind: r.kind, text: r.text }); return;
      }
      if (r.mode === "confirm") {
        toLogin({ notice: `Almost done: we've emailed a confirmation link to ${email}. Tap it (check spam and promotions); it works in any browser. Then log in here with the same email and password.` });
        return;
      }
      // No confirmation needed: log in from this browser.
      try {
        const { error } = await createClient().auth.signInWithPassword({ email, password });
        if (error) {
          const x = explainAuthError((error as { code?: string }).code, error.message, "signin", (error as { status?: number }).status);
          if (x.kind !== "network") { void reportAuthFailure(email, (error as { code?: string }).code || "", error.message, "signin"); toLogin({ notice: "Your account is ready. Log in with your email and password." }); return; }
          throw error;
        }
      } catch {
        const f = await signInFallback(email, password, next);
        if (f.ok) { window.location.assign(f.next); return; }
        toLogin({ notice: "Your account is ready. Log in with your email and password." }); return;
      }
      const a = await afterSignIn(next);
      window.location.assign(a.next);
    } catch {
      setMsg({ kind: "network", text: "We couldn't reach the server. Check your connection and try again." });
    } finally { setBusy(false); }
  }

  return (
    <>
      {msg && <p className="alert bad" role="alert">{msg.text}</p>}
      <form onSubmit={onSubmit} className="stack">
        <label className="fld">Your name<input name="full_name" autoComplete="name" required maxLength={80} /></label>
        <label className="fld">Email<input name="email" type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required /></label>
        <label className="fld">Password<input name="password" type="password" autoComplete="new-password" autoCapitalize="none" autoCorrect="off" required minLength={8} /><span className="note">At least 8 characters. Write it down: you&apos;ll need it to log in.</span></label>
        <label className="check"><input type="checkbox" name="terms" required /> <span>I agree to the <Link href="/legal/terms" target="_blank">terms</Link> and <Link href="/legal/privacy" target="_blank">privacy policy</Link>.</span></label>
        <label className="check"><input type="checkbox" name="marketing" /> <span>Send me course news and offers by email (optional; unsubscribe any time).</span></label>
        <button className="btn" type="submit" disabled={busy}>{busy ? "Creating your account…" : "Create my account"}</button>
      </form>
    </>
  );
}
