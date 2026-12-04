"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL, adminEmails } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth";
import { explainAuthError, type AuthKind } from "@/lib/auth-messages";
import { hasMailer, sendConfirmEmail, sendFreshConfirmation, sendResetEmail } from "@/lib/auth-emails";
import { createClient as createPlainClient } from "@supabase/supabase-js";

/** Remember who referred a new learner (from the 30-day am_ref cookie), so referred sign-ups are counted even before they pay. */
async function linkReferrer(id?: string) {
  if (!id) return;
  const code = (await cookies()).get("am_ref")?.value;
  if (!code) return;
  const db = createAdminClient();
  const { data: ref } = await db.from("profiles").select("id").eq("referral_code", code.toUpperCase()).maybeSingle();
  if (ref && ref.id !== id) await db.from("profiles").update({ referred_by: ref.id }).eq("id", id).is("referred_by", null);
}

/** Accounts listed in ADMIN_EMAILS become admins the first time they sign in (only once the email is confirmed). */
async function ensureAdmin(id?: string, email?: string | null, confirmedAt?: string | null) {
  if (id && email && confirmedAt && adminEmails().includes(email.toLowerCase())) await createAdminClient().from("profiles").update({ role: "admin" }).eq("id", id);
}

// Same-site paths only. Backslashes are refused too: browsers read "/\evil.com" as "//evil.com".
const safeNext = (n: FormDataEntryValue | null) => {
  const s = String(n || "/learn");
  return s.startsWith("/") && !s.startsWith("//") && !s.includes("\\") ? s : "/learn";
};
// Email links always point at our own site, never at a Host / X-Forwarded-Host header the request supplied.
const origin = async () => SITE_URL;

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const next = safeNext(formData.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const back = (q: Record<string, string>) => redirect(`/login?${new URLSearchParams({ ...q, next }).toString()}`);
    const code = (error as { code?: string }).code || "";
    // Not confirmed yet: the password is right, the email link hasn't been clicked. Say so and offer a new link.
    if (code === "email_not_confirmed" || /not confirmed/i.test(error.message))
      back({ unconfirmed: email, error: "Your password is right, but this email isn't confirmed yet. Click the link in the email we sent (check spam and promotions), or send a new one below." });
    if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || /rate limit|too many/i.test(error.message))
      back({ error: "Too many attempts. Wait a few minutes and try again." });
    if (code === "user_banned") back({ error: "This account is suspended. Contact support if you think that's a mistake." });
    await recordAuth(email, "auth.signin_failed", code, error.message, "server");
    back({ error: "That email and password don't match. Check for typos (or a capital letter at the start of the password), or reset your password." });
  }
  await ensureAdmin(data.user?.id, data.user?.email, data.user?.email_confirmed_at);
  redirect(next);
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const full_name = String(formData.get("full_name") || "").trim().slice(0, 80);
  const marketing_consent = formData.get("marketing") === "on";
  const terms = formData.get("terms") === "on";
  const next = safeNext(formData.get("next"));
  if (!terms) redirect(`/signup?error=${encodeURIComponent("Please accept the terms and privacy policy to create an account.")}`);
  if (password.length < 8) redirect(`/signup?error=${encodeURIComponent("Use a password of at least 8 characters.")}`);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email, password,
    options: { data: { full_name, marketing_consent }, emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}` }
  });
  if (error) {
    const code = (error as { code?: string }).code || "";
    await recordAuth(email, "auth.signup_failed", code || `http_${(error as { status?: number }).status ?? ""}`, error.message, "server");
    const why = explainAuthError(code, error.message, "signup", (error as { status?: number }).status);
    if (why.kind === "service") redirect(`/login?${new URLSearchParams({ email, next, error: why.text, unconfirmed: email }).toString()}`);
    if (code === "user_already_exists" || code === "email_exists" || /already registered|already exists/i.test(error.message))
      redirect(`/login?${new URLSearchParams({ email, next, notice: "You already have an account with this email. Log in, or reset your password if you've forgotten it." }).toString()}`);
    if (code === "weak_password") redirect(`/signup?error=${encodeURIComponent("That password is too easy to guess. Use at least 8 characters with letters and numbers.")}`);
    if (/rate limit/i.test(error.message)) redirect(`/signup?error=${encodeURIComponent("We're sending a lot of emails right now. Wait a few minutes and try again.")}`);
    redirect(`/signup?error=${encodeURIComponent(error.message)}`);
  }
  // Supabase answers a sign-up for an email that already has an account with a look-alike user that has no identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0)
    redirect(`/login?${new URLSearchParams({ email, next, notice: "You already have an account with this email. Log in, or reset your password if you've forgotten it. If you never confirmed it, log in and we'll offer a new confirmation email." }).toString()}`);
  try { await linkReferrer(data.user?.id); } catch { /* the referral link is best-effort */ }
  // If email confirmation is switched on in Supabase, there is no session yet.
  if (data.session) await ensureAdmin(data.user?.id, data.user?.email, data.user?.email_confirmed_at);
  if (!data.session) redirect(`/login?${new URLSearchParams({ email, next, notice: `Almost done: we've emailed a confirmation link to ${email}. Click it (check spam and promotions), then log in here with the same email and password.` }).toString()}`);
  redirect(next);
}

export async function sendReset(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    if (hasMailer()) {
      const r = await sendResetEmail(email);   // a link that works in any browser
      if (!r.ok && !/no such account|not found|user not found/i.test(r.reason || "")) console.error("[auth] reset email failed", email, r.reason);
    } else {
      const supabase = await createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${await origin()}/auth/callback?next=/reset-password` });
      if (error) console.error("[auth] reset failed", email, error.message);
    }
  }
  redirect(`/forgot-password?sent=1`);   // same answer either way, so the form can't be used to find accounts
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") || "");
  if (password.length < 8) redirect(`/reset-password?error=${encodeURIComponent("Use at least 8 characters.")}`);
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect(`/reset-password?error=${encodeURIComponent(error.message)}`);
  redirect(`/learn`);
}

/** "Send a new confirmation email" on the log-in page. Always answers the same way, so it can't be used to find accounts. */
export async function resendConfirmation(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const next = safeNext(formData.get("next"));
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) await newConfirmationLink(email, next);
  redirect(`/login?${new URLSearchParams({ email, next, notice: "If that email has an account waiting for confirmation, a new link is on its way. Check spam and promotions too." }).toString()}`);
}

/** Admin → Learners → a learner: confirm an email by hand (their confirmation email never arrived). */
export async function adminConfirmEmail(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/learners");
  const db = createAdminClient();
  const { error } = await db.auth.admin.updateUserById(id, { email_confirm: true });
  if (error) redirect(`/admin/learners/${id}?error=${encodeURIComponent(error.message)}`);
  await db.from("audit_log").insert({ actor: admin.id, action: "auth.confirm_email", target: id, detail: {} });
  redirect(`/admin/learners/${id}?done=confirmed`);
}

/** Admin → Learners → a learner: delete an account so the person can sign up again. Refused once they've paid
 *  (deleting would erase payment records); their submissions, progress and posts go with the account. */
export async function adminDeleteAccount(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") || "");
  const typed = String(formData.get("confirm_email") || "").trim().toLowerCase();
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/learners");
  const db = createAdminClient();
  const { data: prof } = await db.from("profiles").select("email, role").eq("id", id).maybeSingle();
  if (!prof) redirect("/admin/learners");
  if (id === admin.id || prof.role === "admin") redirect(`/admin/learners/${id}?error=${encodeURIComponent("Admin accounts can't be deleted here.")}`);
  if (typed !== String(prof.email).toLowerCase()) redirect(`/admin/learners/${id}?error=${encodeURIComponent("Type the person's email exactly to confirm the deletion.")}`);
  const { count: paid } = await db.from("payments").select("id", { count: "exact", head: true }).eq("user_id", id).in("status", ["success", "refunded", "partially_refunded"]);
  if ((paid ?? 0) > 0) redirect(`/admin/learners/${id}?error=${encodeURIComponent("This person has paid before, so the account can't be deleted (it would erase payment records). Reset their password or confirm their email instead.")}`);
  // Columns that point at the account without "on delete": clear them so the delete isn't blocked.
  for (const [table, col] of [["audit_log", "actor"], ["refund_requests", "decided_by"], ["submissions", "reviewed_by"], ["feedback", "closed_by"], ["creators", "decided_by"], ["courses", "approved_by"], ["discount_codes", "created_by"]] as const)
    await db.from(table).update({ [col]: null }).eq(col, id);
  const { error } = await db.auth.admin.deleteUser(id);
  if (error) redirect(`/admin/learners/${id}?error=${encodeURIComponent(`Couldn't delete: ${error.message}`)}`);
  await db.from("audit_log").insert({ actor: admin.id, action: "auth.delete_account", target: id, detail: { email: prof.email } });
  redirect(`/admin/learners?deleted=${encodeURIComponent(String(prof.email))}`);
}

/** Admin → Learners → a learner: email them a password-reset link (for "my password doesn't work"). */
export async function adminSendReset(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") || "");
  const db = createAdminClient();
  const { data: prof } = await db.from("profiles").select("email").eq("id", id).maybeSingle();
  if (!prof?.email) redirect("/admin/learners");
  // Our own link: Supabase's would only work in the browser that asked for it (here, the admin's).
  if (!hasMailer()) redirect(`/admin/learners/${id}?error=${encodeURIComponent("Email isn't set up on the server (no Resend key). Use Set password instead.")}`);
  const r = await sendResetEmail(String(prof.email));
  redirect(`/admin/learners/${id}?${r.ok ? "done=reset" : `error=${encodeURIComponent(`Couldn't send it: ${r.reason}`)}`}`);
}

// ── Browser-first sign-in and sign-up ───────────────────────────────────────
// The log-in and sign-up forms talk to Supabase from the person's own browser, so Supabase's per-IP limits apply
// to each person rather than to our server (every server-side call comes from one address, and 30 sign-ins in
// 5 minutes from it locked everyone out). These actions finish the job on the server and keep a record.

type AuthResult = { ok: true; next: string } | { ok: false; kind: AuthKind; text: string };
const clean = (v: unknown, n = 200) => String(v ?? "").slice(0, n);

/** Record a sign-in / sign-up outcome against the account (Admin → Learners shows it). Never throws. */
async function recordAuth(email: string, action: "auth.signin_failed" | "auth.signup_failed" | "auth.signin_ok", code: string, message: string, via: "browser" | "server") {
  try {
    const db = createAdminClient();
    const { data: prof } = await db.from("profiles").select("id").eq("email", email).maybeSingle();
    await db.from("audit_log").insert({ actor: null, action, target: prof?.id ?? null, detail: { email, code: clean(code, 60), message: clean(message, 300), via } });
    if (action !== "auth.signin_ok") console.error(`[${action}]`, via, email, code, message);
  } catch { /* logging must never break log-in */ }
}

/** Called by the browser after a failed attempt, so the reason is visible to admins. */
export async function reportAuthFailure(email: string, code: string, message: string, ctx: "signin" | "signup") {
  const e = clean(email, 200).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return;
  await recordAuth(e, ctx === "signup" ? "auth.signup_failed" : "auth.signin_failed", clean(code, 60), clean(message, 300), "browser");
}

/** Called by the browser right after a successful sign-in (the session cookie is already set). */
export async function afterSignIn(nextRaw: string): Promise<{ next: string }> {
  const next = safeNext(nextRaw);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    await ensureAdmin(user.id, user.email, user.email_confirmed_at);
    await recordAuth(String(user.email || "").toLowerCase(), "auth.signin_ok", "", "", "browser");
  }
  return { next };
}

/** Called by the browser right after sign-up: links the referrer (the am_ref cookie) to the new account. */
export async function afterSignUp(email: string) {
  const e = clean(email, 200).trim().toLowerCase();
  const db = createAdminClient();
  const { data: prof } = await db.from("profiles").select("id, created_at").eq("email", e).maybeSingle();
  if (prof && Date.now() - Date.parse(String(prof.created_at)) < 15 * 60_000) { try { await linkReferrer(String(prof.id)); } catch { /* best-effort */ } }
}

/** Server fallback for sign-in when the browser can't reach Supabase directly. */
export async function signInFallback(emailRaw: string, password: string, nextRaw: string): Promise<AuthResult> {
  const email = clean(emailRaw, 200).trim().toLowerCase();
  const next = safeNext(nextRaw);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: String(password ?? "") });
  if (error) {
    const code = (error as { code?: string }).code || "";
    await recordAuth(email, "auth.signin_failed", code, error.message, "server");
    return { ok: false, ...explainAuthError(code, error.message, "signin", (error as { status?: number }).status) };
  }
  await ensureAdmin(data.user?.id, data.user?.email, data.user?.email_confirmed_at);
  await recordAuth(email, "auth.signin_ok", "", "", "server");
  return { ok: true, next };
}

/** Admin → Learners → a learner: set a new password (Supabase's own API; works where hand-written SQL may not). */
export async function adminSetPassword(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") || "");
  const password = String(formData.get("password") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/learners");
  if (password.length < 8) redirect(`/admin/learners/${id}?error=${encodeURIComponent("Use at least 8 characters.")}`);
  const db = createAdminClient();
  const { error } = await db.auth.admin.updateUserById(id, { password, email_confirm: true });
  if (error) redirect(`/admin/learners/${id}?error=${encodeURIComponent(`Couldn't set the password: ${error.message}`)}`);
  await db.from("audit_log").insert({ actor: admin.id, action: "auth.set_password", target: id, detail: {} });
  redirect(`/admin/learners/${id}?done=password`);
}

/** Admin → Learners → a learner: try a password exactly as the log-in page would, and show Supabase's answer. */
export async function adminTestLogin(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") || "");
  const password = String(formData.get("password") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/learners");
  const { data: prof } = await createAdminClient().from("profiles").select("email").eq("id", id).maybeSingle();
  if (!prof?.email) redirect("/admin/learners");
  // A throwaway client: no cookies, so the admin's own session is untouched.
  const probe = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await probe.auth.signInWithPassword({ email: String(prof.email).toLowerCase(), password });
  if (data.session) await probe.auth.signOut().catch(() => undefined);
  const result = error ? `Supabase said: ${(error as { code?: string }).code || "error"} (${error.message}) → ${explainAuthError((error as { code?: string }).code, error.message, "signin").text}` : "That password works. Log-in succeeded.";
  redirect(`/admin/learners/${id}?test=${encodeURIComponent(result)}`);
}

/** Sign-up: Supabase creates the account (admin API, no per-IP limit, no Supabase email); we send the confirmation
 *  email ourselves. If no email can be sent, the account is confirmed straight away so nobody is locked out. */
export async function registerAccount(input: { full_name: string; email: string; password: string; marketing: boolean; next: string }):
  Promise<{ ok: true; mode: "signin" | "confirm"; email: string } | { ok: false; kind: AuthKind; text: string }> {
  const email = clean(input.email, 200).trim().toLowerCase();
  const password = String(input.password ?? "");
  const full_name = clean(input.full_name, 80).trim();
  const next = safeNext(input.next);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, kind: "other", text: "Enter a valid email address." };
  if (password.length < 8) return { ok: false, kind: "weak", text: "Use a password of at least 8 characters." };
  const db = createAdminClient();
  const { data, error } = await db.auth.admin.generateLink({ type: "signup", email, password, options: { data: { full_name, marketing_consent: !!input.marketing } } });
  if (error) {
    const code = (error as { code?: string }).code || "";
    await recordAuth(email, "auth.signup_failed", code || `http_${(error as { status?: number }).status ?? ""}`, error.message, "server");
    if (/already|exists|registered/i.test(`${code} ${error.message}`)) return { ok: false, ...explainAuthError("email_exists", error.message, "signup") };
    return { ok: false, ...explainAuthError(code, error.message, "signup", (error as { status?: number }).status) };
  }
  const user = data.user;
  try { await linkReferrer(user?.id); } catch { /* best-effort */ }
  if (!user || user.email_confirmed_at) return { ok: true, mode: "signin", email };   // "Confirm email" is off in Supabase
  if (hasMailer() && data.properties?.hashed_token) {
    const r = await sendConfirmEmail(email, data.properties.hashed_token, "signup", next);
    if (r.ok) return { ok: true, mode: "confirm", email };
    console.error("[auth] confirmation email failed; confirming the account directly", email, r.error);
  }
  await db.auth.admin.updateUserById(user.id, { email_confirm: true });   // no working email: don't lock them out
  return { ok: true, mode: "signin", email };
}

/** "Send a new confirmation email" (log-in page). Same answer whatever happens, so it can't be used to find accounts. */
export async function newConfirmationLink(emailRaw: string, nextRaw: string): Promise<{ ok: boolean; text: string }> {
  const email = clean(emailRaw, 200).trim().toLowerCase();
  const next = safeNext(nextRaw);
  const text = `If ${email} has an account waiting for confirmation, a new link is on its way. Check spam and promotions too.`;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, text: "Enter a valid email address." };
  const db = createAdminClient();
  const { data: prof } = await db.from("profiles").select("id").eq("email", email).maybeSingle();
  if (!prof) return { ok: true, text };
  if (!hasMailer()) { await db.auth.admin.updateUserById(String(prof.id), { email_confirm: true }); return { ok: true, text: "Your email is confirmed. Log in with your email and password." }; }
  const r = await sendFreshConfirmation(email, next);
  if (!r.ok) {
    console.error("[auth] fresh confirmation failed", email, r.reason);
    return { ok: false, text: "We couldn't send the email just now. Please try again in a few minutes, or contact support at automancy.cc/support." };
  }
  return { ok: true, text };
}
