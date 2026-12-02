"use client";
import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { explainAuthError, type AuthExplained } from "@/lib/auth-messages";
import { afterSignIn, afterSignUp, reportAuthFailure, signUp } from "@/lib/actions/auth";

/** Sign-up straight from the browser to Supabase, with the server action as a fallback. */
export function SignupForm({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<AuthExplained | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") || "").trim().toLowerCase();
    const password = String(form.get("password") || "");
    const full_name = String(form.get("full_name") || "").trim().slice(0, 80);
    const marketing_consent = form.get("marketing") === "on";
    if (form.get("terms") !== "on") { setMsg({ kind: "other", text: "Please accept the terms and privacy policy to create an account." }); return; }
    if (password.length < 8) { setMsg({ kind: "weak", text: "Use a password of at least 8 characters." }); return; }
    setBusy(true); setMsg(null);
    const toLogin = (notice: string) => window.location.assign(`/login?${new URLSearchParams({ email, next, notice }).toString()}`);
    try {
      let res;
      try {
        res = await createClient().auth.signUp({
          email, password,
          options: { data: { full_name, marketing_consent }, emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` }
        });
      } catch {
        form.set("email", email); form.set("next", next);
        await signUp(form);   // the server tries instead (it redirects when done)
        return;
      }
      const { data, error } = res;
      if (error) {
        const code = (error as { code?: string }).code || "";
        const x = explainAuthError(code, error.message, "signup", (error as { status?: number }).status);
        if (x.kind === "network") { form.set("email", email); form.set("next", next); await signUp(form); return; }
        void reportAuthFailure(email, code || `http_${(error as { status?: number }).status ?? ""}`, error.message, "signup");
        if (x.kind === "exists") { toLogin(x.text); return; }
        if (x.kind === "service") { window.location.assign(`/login?${new URLSearchParams({ email, next, error: x.text, unconfirmed: email }).toString()}`); return; }
        setMsg(x); return;
      }
      // An email that already has an account comes back as a look-alike user with no identities.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        toLogin("You already have an account with this email. Log in, or reset your password if you've forgotten it.");
        return;
      }
      void afterSignUp(email);
      if (data.session) { const r = await afterSignIn(next); window.location.assign(r.next); return; }
      toLogin(`Almost done: we've emailed a confirmation link to ${email}. Click it (check spam and promotions), then log in here with the same email and password.`);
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
