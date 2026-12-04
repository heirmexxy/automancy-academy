"use server";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { confirmAllPending, testSignupEmail } from "@/lib/system-check";

const back = (q: Record<string, string>): never => redirect(`/admin/system?${new URLSearchParams(q).toString()}`);

/** Sends a test email through Resend (the path receipts, refunds and support answers use). */
export async function sendTestEmail(fd: FormData) {
  const admin = await requireAdmin();
  const to = String(fd.get("to") || admin.email || "").trim();
  const r = await sendEmail(to, "Automancy test email", "<p>This is a test from Admin → System check. If you can read it, site emails work.</p>");
  back(r.ok ? { email_ok: `Resend accepted the email to ${to}. Check the inbox (and spam).` } : { email_bad: r.skipped ? "No Resend key on the server: run bash deploy-automancy.sh --add-keys" : `Resend refused it: ${r.error}${/domain|verify/i.test(r.error || "") ? " (verify automancy.cc in Resend → Domains)" : ""}` });
}

/** Sends a real sign-up confirmation email through Supabase's SMTP settings. */
export async function runSignupEmailTest(fd: FormData) {
  await requireAdmin();
  const r = await testSignupEmail(String(fd.get("to") || ""));
  back(r.ok ? { signup_ok: r.message } : { signup_bad: r.message });
}

/** Confirms every account that is still waiting for its confirmation email. */
export async function confirmEveryone() {
  const admin = await requireAdmin();
  const n = await confirmAllPending();
  await createAdminClient().from("audit_log").insert({ actor: admin.id, action: "auth.confirm_all", target: null, detail: { confirmed: n } });
  back({ confirmed: String(n) });
}
