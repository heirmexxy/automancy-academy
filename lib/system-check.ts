import "server-only";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { SITE_URL, adminEmails } from "@/lib/config";
import { COURSE } from "@/lib/course";

/**
 * Admin → System check: tests every part of the platform from the live server against the real services,
 * and says how to fix what fails. Nothing here changes data except the sign-in round trip, which creates
 * a throwaway account and deletes it again.
 */
export type Status = "ok" | "warn" | "fail" | "off";
export type Check = { area: string; name: string; status: Status; detail: string; fix?: string };

const TABLES: Record<string, string[]> = {
  "0001": ["profiles", "enrollments", "progress", "settings", "audit_log"],
  "0002": ["payments", "refund_requests", "payouts", "referral_earnings", "payout_accounts", "waitlist"],
  "0003": ["submissions", "certificates", "review_usage"],
  "0004": ["challenges", "posts", "comments", "claps", "reports", "votes", "hire_profiles", "hire_requests"],
  "0005": ["tts_cache", "tts_usage", "assistant_usage"],
  "0006": ["feedback"],
  "0007": ["creators", "courses", "course_sections", "course_lessons", "course_enrollments", "course_checkouts", "course_progress", "course_reviews", "creator_earnings"],
  "0009": ["wa_links", "wa_link_codes", "wa_sessions", "wa_messages", "wa_media_ids"],
  "0011": ["discount_codes", "discount_redemptions"],
  "0013": ["certificate_courses"],
  "0014": ["platform_prices"],
  "0015": ["agent_runs", "agent_flags", "support_tickets"]
};

const env = (k: string) => (process.env[k] || "").trim();
const timed = <T,>(p: Promise<T>, ms = 15_000) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`no answer after ${ms / 1000}s`)), ms))]);
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function runSystemCheck(): Promise<Check[]> {
  const out: Check[] = [];
  const add = (c: Check) => out.push(c);

  // ── 1. Server settings ─────────────────────────────────────────────────────
  const url = env("NEXT_PUBLIC_SUPABASE_URL"), anon = env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), service = env("SUPABASE_SERVICE_ROLE_KEY");
  add({ area: "Server", name: "Supabase keys", status: url && anon && service ? "ok" : "fail",
    detail: url ? `URL ${url.replace(/^https:\/\//, "")} · publishable key ${anon ? "set" : "MISSING"} · secret key ${service ? "set" : "MISSING"}` : "Supabase URL is missing",
    fix: "On the server: bash deploy-automancy.sh --keys" });
  if (!url || !anon || !service) return out;
  add({ area: "Server", name: "Website address", status: SITE_URL === "https://automancy.cc" ? "ok" : "warn", detail: SITE_URL,
    fix: "NEXT_PUBLIC_SITE_URL in /etc/automancy/env should be https://automancy.cc" });
  const admins = adminEmails();
  add({ area: "Server", name: "Admin emails", status: admins.length ? "ok" : "fail", detail: admins.join(", ") || "none set", fix: "bash deploy-automancy.sh --keys" });
  add({ area: "Server", name: "Scheduled jobs secret", status: env("CRON_SECRET") ? "ok" : "warn", detail: env("CRON_SECRET") ? "set" : "missing: agents and reminders won't run on schedule", fix: "Re-run bash deploy-automancy.sh (it creates one)" });

  const db = createAdminClient();

  // ── 2. Database ────────────────────────────────────────────────────────────
  try {
    const { error } = await timed(Promise.resolve(db.from("profiles").select("id", { head: true, count: "exact" })));
    add({ area: "Database", name: "Connection", status: error ? "fail" : "ok", detail: error ? error.message : "Supabase answers with the secret key", fix: error ? "Check the Supabase URL and secret key (bash deploy-automancy.sh --keys)" : undefined });
    if (error) return out;
  } catch (e) { add({ area: "Database", name: "Connection", status: "fail", detail: errMsg(e), fix: "Check the server can reach supabase.co, and the keys" }); return out; }

  const missing: string[] = [];
  await Promise.all(Object.entries(TABLES).flatMap(([mig, ts]) => ts.map(async t => {
    const { error } = await db.from(t).select("*", { head: true, count: "exact" });
    if (error && /does not exist|could not find|schema cache|PGRST205|42P01/i.test(`${error.code} ${error.message}`)) missing.push(`${t} (${mig})`);
  })));
  add({ area: "Database", name: "Tables", status: missing.length ? "fail" : "ok",
    detail: missing.length ? `Missing: ${missing.sort().join(", ")}` : `All ${Object.values(TABLES).flat().length} tables present`,
    fix: missing.length ? "Run the database update(s) for the migration numbers shown, in Supabase → SQL Editor" : undefined });
  try {
    const { data: buckets } = await db.storage.listBuckets();
    const names = (buckets || []).map(b => b.name);
    const need = ["tts", "wa-media"].filter(b => !names.includes(b));
    add({ area: "Database", name: "File storage", status: need.length ? "warn" : "ok", detail: need.length ? `Missing buckets: ${need.join(", ")}` : "Buckets tts and wa-media present", fix: need.length ? "Run the full database setup file again (it's safe)" : undefined });
  } catch (e) { add({ area: "Database", name: "File storage", status: "warn", detail: errMsg(e) }); }
  const { data: priceRow } = await db.from("platform_prices").select("updated_at").eq("id", 1).maybeSingle();
  add({ area: "Database", name: "Prices and fees", status: "ok", detail: priceRow ? `Admin prices saved ${String(priceRow.updated_at).slice(0, 10)}` : "Using the default prices (nothing saved in Admin yet)" });

  // ── 3. Sign-up and log-in ──────────────────────────────────────────────────
  let autoconfirm: boolean | null = null;
  try {
    const r = await timed(fetch(`${url}/auth/v1/settings`, { headers: { apikey: anon } }));
    const s = await r.json() as { disable_signup?: boolean; mailer_autoconfirm?: boolean; external?: { email?: boolean } };
    autoconfirm = !!s.mailer_autoconfirm;
    add({ area: "Accounts", name: "Supabase sign-up settings", status: s.disable_signup || s.external?.email === false ? "fail" : "ok",
      detail: `Email sign-up ${s.external?.email === false ? "OFF" : "on"} · new sign-ups ${s.disable_signup ? "BLOCKED" : "allowed"} · "Confirm email" ${autoconfirm ? "OFF (people can log in straight away)" : "ON (people must click the email link first)"}`,
      fix: s.disable_signup ? "Supabase → Authentication → Sign In / Providers: allow new users to sign up" : undefined });
  } catch (e) { add({ area: "Accounts", name: "Supabase sign-up settings", status: "warn", detail: `Couldn't read them: ${errMsg(e)}` }); }

  // Round trip: create a confirmed throwaway account, check the profile trigger, log in as the browser would, delete it.
  const probeEmail = `system-check-${Date.now()}@automancy.cc`;
  const probePass = `Chk-${Math.random().toString(36).slice(2)}-${Date.now()}`;
  let probeId: string | null = null;
  try {
    const { data: created, error: cErr } = await db.auth.admin.createUser({ email: probeEmail, password: probePass, email_confirm: true, user_metadata: { full_name: "System check" } });
    if (cErr || !created.user) throw new Error(`creating an account failed: ${cErr?.message}`);
    probeId = created.user.id;
    const { data: prof } = await db.from("profiles").select("id, referral_code").eq("id", probeId).maybeSingle();
    add({ area: "Accounts", name: "New account → profile", status: prof ? "ok" : "fail", detail: prof ? "A new account gets its profile automatically" : "The account was created but no profile row appeared: the database's sign-up trigger is broken",
      fix: prof ? undefined : "Run the full database setup file again in the SQL Editor" });
    const probe = createPlainClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: si, error: sErr } = await timed(probe.auth.signInWithPassword({ email: probeEmail, password: probePass }));
    add({ area: "Accounts", name: "Log in with email and password", status: sErr ? "fail" : "ok",
      detail: sErr ? `Supabase refused a correct password: ${(sErr as { code?: string }).code || ""} ${sErr.message} (HTTP ${(sErr as { status?: number }).status ?? "?"})` : "A correct password logs in",
      fix: sErr ? (/rate|429/i.test(`${sErr.message} ${(sErr as { status?: number }).status}`) ? "Supabase → Authentication → Rate Limits: raise 'sign-ups and sign-ins'" : "Send this line to Claude") : undefined });
    if (si?.session) await probe.auth.signOut().catch(() => undefined);
  } catch (e) {
    add({ area: "Accounts", name: "Log in with email and password", status: "fail", detail: errMsg(e), fix: "Send this line to Claude" });
  } finally {
    if (probeId) { await db.from("audit_log").update({ actor: null }).eq("actor", probeId); await db.auth.admin.deleteUser(probeId).catch(() => undefined); }
  }

  // Who is stuck: accounts that never confirmed / never logged in, and failed log-ins this week.
  try {
    const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const users = (list?.users || []).filter(u => !String(u.email || "").startsWith("system-check-"));
    const unconfirmed = users.filter(u => !u.email_confirmed_at);
    const never = users.filter(u => u.email_confirmed_at && !u.last_sign_in_at);
    const { data: profs } = await db.from("profiles").select("id").in("id", users.map(u => u.id).slice(0, 1000));
    const noProfile = users.length - (profs || []).length;
    add({ area: "Accounts", name: "People who can't get in", status: unconfirmed.length || noProfile ? "warn" : "ok",
      detail: `${users.length} accounts · ${unconfirmed.length} never confirmed their email${unconfirmed.length ? ` (${unconfirmed.slice(0, 5).map(u => u.email).join(", ")}${unconfirmed.length > 5 ? "…" : ""})` : ""} · ${never.length} confirmed but never logged in · ${noProfile} without a profile`,
      fix: unconfirmed.length ? `${autoconfirm ? "Confirm email is now off, so " : ""}open each one in Admin → Learners and use Set password (it confirms them), or the button below to confirm everyone` : undefined });
  } catch (e) { add({ area: "Accounts", name: "People who can't get in", status: "warn", detail: errMsg(e) }); }
  const { data: fails } = await db.from("audit_log").select("detail").in("action", ["auth.signin_failed", "auth.signup_failed"]).gte("at", new Date(Date.now() - 7 * 864e5).toISOString()).limit(2000);
  const byCode = new Map<string, number>();
  for (const f of fails || []) { const c = String((f.detail as { code?: string })?.code || "unknown"); byCode.set(c, (byCode.get(c) || 0) + 1); }
  const codes = [...byCode.entries()].sort((a, b) => b[1] - a[1]);
  const bad = codes.filter(([c]) => !["invalid_credentials", "user_already_exists", "email_exists"].includes(c));
  add({ area: "Accounts", name: "Failed log-ins and sign-ups (7 days)", status: bad.length ? "warn" : "ok",
    detail: codes.length ? codes.map(([c, n]) => `${c} × ${n}`).join(" · ") : "None recorded",
    fix: bad.some(([c]) => /rate/.test(c)) ? "Supabase → Authentication → Rate Limits: raise the limits" : bad.some(([c]) => /http_5|unexpected|email/.test(c)) ? "Sign-up emails are failing: check Supabase SMTP settings and that the domain is Verified in Resend (use the test below)" : bad.some(([c]) => c === "email_not_confirmed") ? "People haven't confirmed their email: turn off Confirm email until emails arrive reliably" : undefined });

  // ── 4. Email ───────────────────────────────────────────────────────────────
  const rk = env("RESEND_API_KEY"), from = env("EMAIL_FROM") || "Automancy Academy <hello@automancy.cc>";
  const fromDomain = (from.match(/@([^>\s]+)/)?.[1] || "").toLowerCase();
  if (!rk) add({ area: "Email", name: "Resend (site emails)", status: "fail", detail: "No Resend key: receipts, refunds, support answers and agent emails are not sent", fix: "On the server: bash deploy-automancy.sh --add-keys" });
  else {
    try {
      const r = await timed(fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${rk}` } }));
      const j = await r.json().catch(() => ({})) as { data?: { name: string; status: string }[]; message?: string; name?: string };
      if (r.status === 401 && /restricted/i.test(`${j.name} ${j.message}`)) add({ area: "Email", name: "Resend (site emails)", status: "ok", detail: `Key set (sending-only, so its domain status can't be read here). Sending from ${from}. Use "Send a test email" below.` });
      else if (!r.ok) add({ area: "Email", name: "Resend (site emails)", status: "fail", detail: `Resend rejected the key: ${j.message || r.status}`, fix: "Create a new key in Resend and run bash deploy-automancy.sh --add-keys" });
      else {
        const d = (j.data || []).find(x => x.name.toLowerCase() === fromDomain);
        add({ area: "Email", name: "Resend (site emails)", status: d?.status === "verified" ? "ok" : "fail",
          detail: d ? `Domain ${d.name}: ${d.status}. Sending from ${from}` : `Sending from ${from}, but ${fromDomain} isn't in your Resend account (domains: ${(j.data || []).map(x => `${x.name} ${x.status}`).join(", ") || "none"})`,
          fix: d?.status === "verified" ? undefined : "Resend → Domains: add/verify automancy.cc (copy its DNS records into Hostinger), and send from an @automancy.cc address" });
      }
    } catch (e) { add({ area: "Email", name: "Resend (site emails)", status: "warn", detail: errMsg(e) }); }
  }
  add({ area: "Email", name: "Supabase sign-up emails", status: autoconfirm ? "off" : "warn",
    detail: autoconfirm ? "Confirm email is off, so Supabase sends no confirmation emails" : "Supabase sends confirmation emails through its SMTP settings. This page can't read those settings: use \"Test the sign-up email\" below.",
    fix: autoconfirm ? undefined : "Supabase → Authentication → Emails → SMTP: host smtp.resend.com, port 465, user resend, password = a Resend key, sender support@automancy.cc" });

  // ── 5. Payments ────────────────────────────────────────────────────────────
  const pk = env("PAYSTACK_SECRET_KEY");
  if (!pk) add({ area: "Payments", name: "Paystack", status: "fail", detail: "No Paystack key: checkout can't take payments", fix: "bash deploy-automancy.sh --keys" });
  else {
    try {
      const r = await timed(fetch("https://api.paystack.co/transaction?perPage=1", { headers: { Authorization: `Bearer ${pk}` } }));
      const j = await r.json().catch(() => ({})) as { status?: boolean; message?: string };
      add({ area: "Payments", name: "Paystack", status: r.ok && j.status ? (pk.startsWith("sk_live_") ? "ok" : "warn") : "fail",
        detail: r.ok && j.status ? `Key works · ${pk.startsWith("sk_live_") ? "LIVE mode (real money)" : "TEST mode (no real money)"}` : `Paystack rejected the key: ${j.message || r.status}`,
        fix: r.ok && j.status ? (pk.startsWith("sk_live_") ? undefined : "Switch to the sk_live_ key when ready: bash deploy-automancy.sh --keys") : "Copy the secret key again from Paystack → Settings → API Keys" });
    } catch (e) { add({ area: "Payments", name: "Paystack", status: "warn", detail: errMsg(e) }); }
  }
  const { data: lastPay } = await db.from("payments").select("status, created_at").order("created_at", { ascending: false }).limit(20);
  const ok = (lastPay || []).filter(p => p.status === "success").length, started = (lastPay || []).filter(p => p.status === "initialized").length;
  add({ area: "Payments", name: "Recent payments", status: lastPay?.length && !ok && started >= 3 ? "warn" : "ok",
    detail: lastPay?.length ? `Last ${lastPay.length}: ${ok} succeeded, ${started} started but not finished` : "No payments yet",
    fix: lastPay?.length && !ok && started >= 3 ? "Payments start but never finish: run the Payment Checker in Admin → Agents, and try a test purchase" : undefined });

  // ── 6. Course content ──────────────────────────────────────────────────────
  add({ area: "Course", name: "Lessons", status: COURSE.items.length > 40 ? "ok" : "fail", detail: `${COURSE.items.length} lessons and projects loaded`, fix: COURSE.items.length > 40 ? undefined : "Rebuild: bash deploy-automancy.sh" });

  // ── 7. AI, voice, WhatsApp (optional) ──────────────────────────────────────
  const ak = env("ANTHROPIC_API_KEY");
  if (!ak) add({ area: "Optional", name: "AI reviewer and Sage (Anthropic)", status: "off", detail: "Not set: missions are checked by the rules only; Sage is off", fix: "bash deploy-automancy.sh --add-keys" });
  else {
    try {
      const r = await timed(fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": ak, "anthropic-version": "2023-06-01" } }));
      add({ area: "Optional", name: "AI reviewer and Sage (Anthropic)", status: r.ok ? "ok" : "fail", detail: r.ok ? "Key works" : `Anthropic rejected the key (HTTP ${r.status})`, fix: r.ok ? undefined : "bash deploy-automancy.sh --add-keys" });
    } catch (e) { add({ area: "Optional", name: "AI reviewer and Sage (Anthropic)", status: "warn", detail: errMsg(e) }); }
  }
  add({ area: "Optional", name: "Nigerian voices (Azure)", status: env("AZURE_SPEECH_KEY") && env("AZURE_SPEECH_REGION") ? "ok" : "off", detail: env("AZURE_SPEECH_KEY") ? `Region ${env("AZURE_SPEECH_REGION") || "MISSING"}` : "Not set: lessons use the browser's voice" });
  add({ area: "Optional", name: "WhatsApp", status: env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_NUMBER_ID") ? "ok" : "off", detail: env("WHATSAPP_TOKEN") ? "Set" : "Not set: the WhatsApp course is off" });

  // ── 8. Scheduled work ──────────────────────────────────────────────────────
  const { data: run } = await db.from("agent_runs").select("started_at, trigger").eq("trigger", "schedule").order("started_at", { ascending: false }).limit(1).maybeSingle();
  const age = run ? (Date.now() - Date.parse(String(run.started_at))) / 3_600_000 : null;
  add({ area: "Automation", name: "Scheduled agents", status: age !== null && age < 3 ? "ok" : "warn",
    detail: age === null ? "No scheduled run recorded yet" : `Last scheduled run ${age < 1 ? "under an hour" : `${Math.round(age)} hours`} ago`,
    fix: age !== null && age < 3 ? undefined : "On the server run bash deploy-automancy.sh (it installs the hourly schedule), then check: cat /etc/cron.d/automancy" });

  return out;
}

/** Sends a real sign-up through Supabase (so its SMTP sends the confirmation email) to a +tagged copy of `email`, then deletes the account. */
export async function testSignupEmail(email: string): Promise<{ ok: boolean; message: string }> {
  const url = env("NEXT_PUBLIC_SUPABASE_URL"), anon = env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const m = /^([^@\s+]+)(?:\+[^@]*)?@([^@\s]+\.[^@\s]+)$/.exec(email.trim().toLowerCase());
  if (!m) return { ok: false, message: "Enter a valid email address." };
  const to = `${m[1]}+automancytest${Date.now() % 100000}@${m[2]}`;
  const probe = createPlainClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const started = Date.now();
  try {
    const { data, error } = await timed(probe.auth.signUp({ email: to, password: `Chk-${Math.random().toString(36).slice(2)}9!`, options: { emailRedirectTo: `${SITE_URL}/auth/callback?next=/learn` } }), 30_000);
    const secs = Math.round((Date.now() - started) / 1000);
    if (data?.user?.id) await createAdminClient().auth.admin.deleteUser(data.user.id).catch(() => undefined);
    if (error) {
      const status = (error as { status?: number }).status;
      return { ok: false, message: `Supabase couldn't send it (after ${secs}s): ${(error as { code?: string }).code || ""} ${error.message === "{}" ? "timed out with no message" : error.message} (HTTP ${status ?? "?"}). ${status && status >= 500 || error.message === "{}" ? "This is the SMTP connection failing: check host smtp.resend.com, port 465 (or try 587), username resend, password = a valid Resend key, and that the sender's domain is Verified in Resend." : /rate/i.test(error.message) ? "Supabase's email limit was hit: wait an hour, and make sure Custom SMTP is on (the built-in sender allows only a few emails an hour)." : ""}`.trim() };
    }
    if (data?.session) return { ok: true, message: `Confirm email is OFF, so Supabase didn't send a confirmation email (sign-up logs people straight in). That's fine for now.` };
    return { ok: true, message: `Supabase accepted it in ${secs}s and sent a confirmation email to ${to}. Check that inbox (and spam) within 2 minutes. If nothing arrives, look in Resend → Emails (or Logs) for the reason. (The test account was deleted, so don't click the link.)` };
  } catch (e) {
    return { ok: false, message: `No answer from Supabase: ${errMsg(e)}. A sign-up that hangs like this is almost always the SMTP settings (wrong port or host).` };
  }
}

/** Confirms every account that never confirmed its email (for use while confirmation emails were failing). */
export async function confirmAllPending(): Promise<number> {
  const db = createAdminClient();
  const { data } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  let n = 0;
  for (const u of data?.users || []) if (!u.email_confirmed_at) { const { error } = await db.auth.admin.updateUserById(u.id, { email_confirm: true }); if (!error) n++; }
  return n;
}
