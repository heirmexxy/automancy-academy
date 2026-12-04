import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { runSystemCheck, type Status } from "@/lib/system-check";
import { confirmEveryone, runSignupEmailTest, sendTestEmail } from "@/lib/actions/system";

export const metadata: Metadata = { title: "System check · Admin" };
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PILL: Record<Status, [string, string]> = { ok: ["ok", "Working"], warn: ["warn", "Check"], fail: ["bad", "Not working"], off: ["", "Not set up"] };

export default async function SystemCheck({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const checks = await runSystemCheck();
  const fails = checks.filter(c => c.status === "fail").length, warns = checks.filter(c => c.status === "warn").length;
  const areas = [...new Set(checks.map(c => c.area))];
  return (
    <div className="stack" style={{ gap: 16 }}>
      <h1 style={{ fontSize: "2rem" }}>System check</h1>
      <p className="muted">Every part of the platform, tested just now from the live server against your real Supabase, Paystack and Resend. Reload the page to test again.</p>
      <p className={`alert ${fails ? "bad" : warns ? "" : "ok"}`} role="status"><b>{fails ? `${fails} not working` : "Nothing broken"}</b>{warns ? ` · ${warns} to check` : ""} · {checks.length} checks</p>
      {sp.email_ok && <p className="alert ok" role="status">{sp.email_ok}</p>}
      {sp.email_bad && <p className="alert bad" role="alert">{sp.email_bad}</p>}
      {sp.signup_ok && <p className="alert ok" role="status">{sp.signup_ok}</p>}
      {sp.signup_bad && <p className="alert bad" role="alert">{sp.signup_bad}</p>}
      {sp.confirmed && <p className="alert ok" role="status">Confirmed {sp.confirmed} account{sp.confirmed === "1" ? "" : "s"}. They can log in now.</p>}

      {areas.map(a => (
        <section key={a} className="stack" style={{ gap: 8 }}>
          <h2 style={{ fontSize: "1.2rem" }}>{a}</h2>
          <div className="scroll"><table className="dt">
            <tbody>{checks.filter(c => c.area === a).map((c, i) => (
              <tr key={i}>
                <td style={{ width: 120 }}><span className={`pill ${PILL[c.status][0]}`}>{PILL[c.status][1]}</span></td>
                <td><b>{c.name}</b><div>{c.detail}</div>{c.fix && c.status !== "ok" ? <div className="note"><b>Fix:</b> {c.fix}</div> : null}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      ))}

      <section className="card stack" style={{ gap: 10 }}>
        <h2 style={{ fontSize: "1.2rem" }}>Tests you can run</h2>
        <form action={sendTestEmail} className="stack" style={{ gap: 6 }}>
          <span className="note"><b>Site emails (Resend):</b> receipts, refunds, support answers, agent emails.</span>
          <div className="row" style={{ gap: 8 }}><input name="to" type="email" defaultValue={me.email || ""} autoCapitalize="none" style={{ maxWidth: 280 }} /><button className="btn sm" type="submit">Send a test email</button></div>
        </form>
        <form action={runSignupEmailTest} className="stack" style={{ gap: 6 }}>
          <span className="note"><b>Sign-up confirmation email (Supabase SMTP):</b> makes a real test sign-up to a copy of your address (yourname+automancytest…@), so the confirmation email comes to your inbox, then deletes the test account. Takes up to 30 seconds.</span>
          <div className="row" style={{ gap: 8 }}><input name="to" type="email" defaultValue={me.email || ""} autoCapitalize="none" style={{ maxWidth: 280 }} /><button className="btn sm" type="submit">Test the sign-up email</button></div>
        </form>
        <form action={confirmEveryone} className="stack" style={{ gap: 6 }}>
          <span className="note"><b>Let everyone in who is stuck:</b> confirms every account still waiting for a confirmation email.</span>
          <div className="row"><button className="btn alt sm" type="submit">Confirm all waiting accounts</button></div>
        </form>
      </section>
    </div>
  );
}
