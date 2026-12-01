import Link from "next/link";
import type { Metadata } from "next";
import { AuthCard } from "@/components/AuthCard";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = { title: "Log in" };

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") && !sp.next.includes("\\") ? sp.next : "/learn";
  return (
    <AuthCard title="Welcome back" sub="Log in to continue your course." error={sp.error} notice={sp.notice}>
      <LoginForm next={next} email={sp.email || sp.unconfirmed} unconfirmed={sp.unconfirmed} />
      <p className="note"><Link href="/forgot-password">Forgot your password?</Link> · New here? <Link href={`/signup${sp.next ? `?next=${encodeURIComponent(sp.next)}` : ""}`}>Create a free account</Link></p>
    </AuthCard>
  );
}
