import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminEmails } from "@/lib/config";

/**
 * Email links that work in ANY browser (phones open them in the Gmail/Outlook in-app browser, which doesn't have the
 * sign-up cookie the /auth/callback "code" flow needs). Supabase email templates point here:
 *   Confirm signup:  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/learn
 *   Reset password:  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password
 *   Magic link:      {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/learn
 *   Change email:    {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=/account
 */
const TYPES: EmailOtpType[] = ["email", "signup", "recovery", "invite", "magiclink", "email_change"];

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token_hash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const nextRaw = url.searchParams.get("next") || (type === "recovery" ? "/reset-password" : "/learn");
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") && !nextRaw.includes("\\") ? nextRaw : "/learn";
  const toLogin = (q: Record<string, string>) => NextResponse.redirect(new URL(`/login?${new URLSearchParams(q).toString()}`, url.origin));
  if (!token_hash || !type || !TYPES.includes(type)) return toLogin({ error: "That link is incomplete. Log in, or ask for a new link." });

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ token_hash, type });
  if (error) {
    if (type === "recovery") return NextResponse.redirect(new URL(`/forgot-password?error=${encodeURIComponent("That reset link has expired or was already used. Ask for a new one below.")}`, url.origin));
    return toLogin({ notice: "That link was already used or has expired. If you've confirmed your email before, just log in. If not, log in and we'll offer you a new confirmation email." });
  }
  const u = data.user;
  if (u?.email && u.email_confirmed_at && adminEmails().includes(u.email.toLowerCase())) {
    await createAdminClient().from("profiles").update({ role: "admin" }).eq("id", u.id);
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
