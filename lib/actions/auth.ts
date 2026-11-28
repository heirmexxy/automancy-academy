"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL, adminEmails } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth";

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
    if (code && code !== "invalid_credentials") console.error("[auth] sign-in failed", code, error.message);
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
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${await origin()}/auth/callback?next=/reset-password` });
  redirect(`/forgot-password?sent=1`);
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
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}` } });
    if (error && /rate limit|seconds/i.test(error.message))
      redirect(`/login?${new URLSearchParams({ email, next, unconfirmed: email, error: "A confirmation email was sent a moment ago. Wait a minute before asking for another." }).toString()}`);
    if (error) console.error("[auth] resend failed", error.message);
  }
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
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(String(prof.email), { redirectTo: `${await origin()}/auth/callback?next=/reset-password` });
  redirect(`/admin/learners/${id}?${error ? `error=${encodeURIComponent(error.message)}` : "done=reset"}`);
}
