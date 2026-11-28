import Link from "next/link";
import type { Metadata } from "next";
import { AuthCard } from "@/components/AuthCard";
import { resendConfirmation, signIn } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Log in" };

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <AuthCard title="Welcome back" sub="Log in to continue your course." error={sp.error} notice={sp.notice}>
      <form action={signIn} className="stack">
        <input type="hidden" name="next" value={sp.next || "/learn"} />
        <label className="fld">Email<input name="email" type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required defaultValue={sp.email || sp.unconfirmed || ""} /></label>
        <label className="fld">Password<input name="password" type="password" autoComplete="current-password" required minLength={8} /></label>
        <button className="btn" type="submit">Log in</button>
      </form>
      {sp.unconfirmed && (
        <form action={resendConfirmation} className="card stack" style={{ gap: 8 }}>
          <input type="hidden" name="email" value={sp.unconfirmed} />
          <input type="hidden" name="next" value={sp.next || "/learn"} />
          <p className="note">No email? We can send a new confirmation link to <b>{sp.unconfirmed}</b>.</p>
          <button className="btn alt" type="submit">Send a new confirmation email</button>
        </form>
      )}
      <p className="note"><Link href="/forgot-password">Forgot your password?</Link> · New here? <Link href={`/signup${sp.next ? `?next=${encodeURIComponent(sp.next)}` : ""}`}>Create a free account</Link></p>
    </AuthCard>
  );
}
