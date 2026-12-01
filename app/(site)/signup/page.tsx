import Link from "next/link";
import type { Metadata } from "next";
import { AuthCard } from "@/components/AuthCard";
import { SignupForm } from "@/components/auth/SignupForm";

export const metadata: Metadata = { title: "Create your free account" };

export default async function Signup({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") && !sp.next.includes("\\") ? sp.next : "/learn";
  return (
    <AuthCard title="Start free" sub="Base Camp (6 lessons and your first project) is free. No card needed." error={sp.error}>
      <SignupForm next={next} />
      <p className="note">Already have an account? <Link href="/login">Log in</Link></p>
    </AuthCard>
  );
}
