# Automancy Academy

The learning platform for **Automancy Academy**: an AI automation course (Zapier, Make, n8n, AI agents, growth and CRM automation, client work) for Nigerian and African learners, built with Kitovu. Live at **https://automancy.cc**.

- Public landing page, pricing, careers, legal pages, certificate verification, Hire talent directory, creator-course catalogue.
- Sign-up and login. Base Camp (lessons 0.1–0.6 and Boss 0) is free; everything else unlocks with a paid plan.
- The full course at `/learn`: 49 lessons, 6 boss projects and a capstone, labs, animated walkthroughs and clips, n8n/Make/Zapier templates, mission sheets, natural Nigerian voices, an AI course assistant ("Sage") and an AI reviewer that marks every mission.
- Paystack checkout (incl. Pay in 3), referrals and payouts, certificates, community, weekly challenges, leaderboard, Story Mode audio downloads, a creator marketplace, and an admin dashboard for all of it.

> **Status (21 Oct 2026).** All code is written, syntax-checked, type-checked against stand-in package types, and the money and marking logic is unit-tested (34 tests). It has **not yet been built or run against real Next.js, Supabase or Paystack**, because packages couldn't be installed where it was written. Expect a few small fixes on the first `npm run build`. Follow "First run" below and fix anything it reports before launch.

---

## ⚠️ Placeholders to replace before launch

Everything below is a placeholder or a decision to confirm. Each writer's detailed list is in `docs/placeholders/` (one file per area). **Search the code for `PLACEHOLDER` to find every marked spot.**

### Keys and accounts (environment variables; never commit them)
| Variable | What | Where to get it | Without it |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Database and login | Supabase → Project settings → API | **App won't work** |
| `PAYSTACK_SECRET_KEY`, `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | Payments | Paystack → Settings → API Keys & Webhooks. **Not stored in this repository: add them at go-live (see "Going live with Paystack" below).** | Checkout pages work as normal, but clicking Pay shows "We couldn't start your payment… no money was taken", and admins get an email |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | AI reviewer and Sage assistant | console.anthropic.com (set a monthly spend limit). Confirm the current model name (default `claude-sonnet-5-5`). | Submissions wait for a person in Admin → AI reviews; Sage is hidden |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | Natural Nigerian voices (`en-NG-AbeoNeural`, `en-NG-EzinneNeural`) and Story Mode MP3s | Azure portal → Speech resource → Keys and Endpoint | Browser voices are used |
| `RESEND_API_KEY`, `EMAIL_FROM` | Receipts, intro requests, creator emails | resend.com (verify the sending domain) | Emails are logged, not sent |
| `ADMIN_EMAILS` | Accounts that become admins at first sign-in | Your email(s) | No admin access |
| `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_PRIVACY_EMAIL` | Domain and contact inboxes | `https://automancy.cc`; create the support@ and privacy@ mailboxes on automancy.cc | Defaults to `automancy.cc` addresses |
| `LINKEDIN_ORG_ID` (optional) | Links certificates to the LinkedIn company page | Your LinkedIn page admin URL | Plain-text organisation name |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_BUSINESS_NUMBER`, `WHATSAPP_GRAPH_VERSION`, `WHATSAPP_TEMPLATE_REMINDER`, `CRON_SECRET` | Learning on WhatsApp (Meta Cloud API) and daily reminders | Meta developer app + WhatsApp Business Account; see "Going live with WhatsApp" below | Account page says "coming soon"; webhook returns 503; no reminders |

### Business and legal
- **Seller details** (`lib/config.ts` → `COMPANY`): set to Twellr Technology Solutions, RC 18061688, Sawmill Area, Iseyin-Saki Expressway, Iseyin, Oyo State. Check the registration type matches CAC records (a business name uses "BN", a company "RC").
- **Legal review by a Nigerian lawyer** of `app/(site)/legal/*` (terms, privacy, refunds, certificate) and `app/(site)/teach/terms` (creator agreement). Data Protection Officer name, courts, NDPC registration, data-region names: `app/(site)/legal/meta.ts`.
- **Creator marketplace terms**: revenue share 70/30, price limits ₦2,000–₦500,000 (`app/(site)/courses/_lib/core.ts` **and** `supabase/migrations/0007_marketplace.sql`), payout schedule, withholding tax, copyright-complaint process, whether referrers earn on creator courses.
- **Prices** are final in `lib/pricing.ts` (rationale and sources in `docs/pricing-rationale.md`). USD checkout needs USD enabled on your Paystack account.
- **Service promises** shown to users: refund reply times, payout timing, Hire talent intro turnaround, creator review time (see `docs/placeholders/payments.md`, `community.md`, `marketplace.md`).

### Content to confirm
- Kitovu figures and awards on the landing page (`components/landing/Sections.tsx`), guide titles, **written consent** to use both photos (`public/img/`).
- Featured videos: 38 of 55 couldn't be confirmed automatically. Open each in `course/docs/lesson-videos.md` once.
- n8n, Make and Zapier templates: checked for structure, not imported into the live tools. Import each once (test keys, test data). Learners can report problems; they appear in Admin → Feedback.
- Platform facts were re-checked in Oct 2026 (`course/docs/fact-check-*.md`); re-check plan limits and prices close to launch.
- Guide name in clips and walkthroughs: "Miracle" (confirm she prefers it to "Nduka").

---

## First run (local)

Needs Node 20+ and a Supabase project.

```bash
cp .env.example .env.local      # fill in at least the three Supabase values and ADMIN_EMAILS
npm install
npm run build                   # fix anything it reports, then:
npm run dev                     # http://localhost:3000
npm test                        # unit tests (money, referrals, reviewer)
```

## Deploy

1. **Supabase** (new project, region near your users).
   - SQL editor: run every file in `supabase/migrations/` **in order** (0001 → 0013). 0005 creates the public `tts` Storage bucket; 0008 holds security fixes and must also be run on a database that already has 0001–0007.
   - Authentication → URL configuration: Site URL `https://automancy.cc`; redirect URL `https://automancy.cc/auth/callback` (add `http://localhost:3000/auth/callback` for local).
   - Authentication → Email: keep "Confirm email" on; customise the templates with the Automancy name. Set up custom SMTP (e.g. Resend) for reliable delivery.
2. **Firebase App Hosting** (hosting; needs the Blaze pay-as-you-go plan, which has a free monthly allowance):
   - Firebase console → create a project → Build → **App Hosting** → *Get started* → connect GitHub and pick `heirmexxy/automancy-academy`, branch `main`, root directory `/`. Every push to `main` then deploys automatically.
   - Settings live in `apphosting.yaml` (in the repo). Store each key as a secret from your computer: install the Firebase CLI (`npm i -g firebase-tools`), `firebase login`, then `firebase apphosting:secrets:set NEXT_PUBLIC_SUPABASE_URL` (and the same for `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`), answering *yes* to grant access. Put your email in `ADMIN_EMAILS`. Only the three Supabase secrets are required for the first deploy; the other services are commented out in `apphosting.yaml`: set each secret first, then uncomment its block and push (a listed secret that doesn't exist fails the build).
   - **Domain:** App Hosting → your backend → *Settings* → *Domains* → add `automancy.cc`, then add the DNS records it shows in Hostinger hPanel → Domains → DNS.
   - **Daily WhatsApp job** (only if you use WhatsApp): Google Cloud console → **Cloud Scheduler** → *Create job*: frequency `30 7 * * *`, time zone UTC, target HTTP GET `https://automancy.cc/api/whatsapp/reminders`, header `Authorization: Bearer <your CRON_SECRET>`.
   - Alternatives: Vercel (import the repo, add the same variables) or one of your own servers running `npm ci && npm run build && npm start` behind Nginx with a cron entry for the daily job.
3. **Paystack**: see "Going live with Paystack" below.
4. **First admin**: put your email in `ADMIN_EMAILS`, sign up at `/signup`, confirm the email. You'll see **Admin** in the header.
5. **Admin → Lesson audio → Generate all lesson audio** once (after Azure keys are set), so Story Mode and Listen are instant.
6. **Test the money loop** with Paystack test keys (or one small live purchase you then refund): buy, refund, Pay in 3, referral. Checklist in `docs/placeholders/payments.md`.

### Deploy on your own VPS (no Firebase)

On an Ubuntu/Debian server (e.g. a Hostinger KVM), as root:

```bash
curl -fsSL https://raw.githubusercontent.com/heirmexxy/automancy-academy/main/scripts/deploy-vps.sh -o deploy-automancy.sh && bash deploy-automancy.sh
```

It asks for the Supabase URL, publishable key, secret key, admin email and (optionally) the Paystack secret key, saves them in `/etc/automancy/env` (root only), builds the site with its own Node 20 in `/opt/automancy-node` (the system Node is untouched), runs it as the `automancy` systemd service on a free local port, adds an Nginx site for automancy.cc, sets up the daily WhatsApp job in `/etc/cron.d/automancy`, and turns on HTTPS (Let's Encrypt) once the domain's A record points at the server (`bash deploy-automancy.sh --ssl` to retry). Run `bash deploy-automancy.sh` again to update to the latest code (it only asks for keys that aren't saved yet); `bash deploy-automancy.sh --keys` asks for the Supabase, admin and Paystack values again; to add another key, `nano /etc/automancy/env` then run it again. The build runs in the background, so a closed terminal doesn't stop it: `tail -f /var/log/automancy-deploy.log` shows its progress. On a server where Dokploy's Traefik owns ports 80/443 it routes the domain through Traefik (a file in `/etc/dokploy/traefik/dynamic/`) instead of installing Nginx.

## Going live with Paystack

The Paystack keys are deliberately **not** in this repository or its history. Do this when taking the product live:

1. **Generate fresh keys.** Paystack Dashboard → Settings → API Keys & Webhooks → generate new Live keys. (Earlier keys were shared in chat during development; don't use them.)
2. **Add them as secrets**, never to the code: `firebase apphosting:secrets:set PAYSTACK_SECRET_KEY` (the `sk_live_…` key) and `firebase apphosting:secrets:set NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` (the `pk_live_…` key). Use the Test keys (`sk_test_…` / `pk_test_…`) while testing. For local work put them in `.env.local` (git-ignored).
3. **Set the webhook**: same Paystack page → Live Webhook URL `https://automancy.cc/api/paystack/webhook` (and the Test Webhook URL for your preview/local tunnel).
4. **Enable channels**: card, bank transfer, USSD; enable USD only if your Paystack account is approved for it (otherwise remove the USD option at checkout).
5. **Redeploy** so the new variables load, then **test the loop**: one purchase (test keys first, or a small live purchase), the confirmation page, access unlocked, then a refund from Admin → Refunds.
6. **Keep the secret key secret**: only in Firebase secrets/`.env.local`; never in code, chat, email or screenshots. If it's ever exposed, regenerate it in Paystack and update the secret.

Checkout is fully built: every price, Pay-in-3 option, referral code box and course Buy button is live on the site. The only missing piece is the keys. Until they are added, clicking Pay shows a polite "we couldn't start your payment, no money was taken" message, the attempt is logged (`audit_log`, action `checkout_failed`) and admins get an email (at most hourly). The moment the keys are set and you redeploy, the same buttons take real payments; no code change is needed.

## System check

Admin → **System check** tests every part from the live server: keys, database tables and storage, a full sign-in round trip (a throwaway account is created, logged in and deleted), who is stuck (unconfirmed / never logged in), failed log-ins by reason, Resend (domain verified?), Paystack (key works, live or test), Anthropic, the course content and the scheduled agents. Buttons send a test site email, run a real sign-up email test, and confirm everyone still waiting.

## Sign-up and log-in emails

Confirmation, new-confirmation and password-reset emails are sent by the site through Resend (`lib/auth-emails.ts`), using one-time tokens from Supabase (`auth.admin.generateLink`) and links to `/auth/confirm` that work in any browser. Supabase's own SMTP is no longer needed for these; if no email can be sent at sign-up, the account is confirmed straight away so nobody is locked out. Log-in happens in the browser (each person's own Supabase rate limit).

## Supabase email templates (optional)

In Supabase → Authentication → Emails → Templates, point the links at `/auth/confirm` so they work in any browser (phones open email links in the mail app's own browser):
- **Confirm signup:** `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/learn`
- **Reset password:** `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`
- **Magic link:** `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/learn`

Log-in tells people when their email isn't confirmed yet (with a "Send a new confirmation email" button) instead of "wrong password", and Admin → Learners → a learner has **Confirm email** for anyone whose email never arrives.

## Prices and fees

Admin → Settings → **Prices and fees**: every product's naira and dollar price and its Pay-in-instalments terms, the referral discount and commission rates, the minimum payout, the refund window, and the creator share and course price limits. Saved values apply at once to the site, checkout and payment checks; the numbers in `lib/pricing.ts` and `MARKET` in `app/(site)/courses/_lib/core.ts` are only the defaults ("Reset everything to the defaults" goes back to them). Needs `supabase/migrations/0014_price_settings.sql`; until it's run, the defaults are used.

## Agents

Admin → **Agents** lists the agents that run Automancy, each switched on/off and set to **act** or **recommend only**: Course Review (on submit), Refunds, Payment Checker, Support (answers the public `/support` form; tickets in Admin → Support), Learner Success, Fraud Watch (flags only), Payouts (approves due earnings, never sends money), Hiring Matchmaker, Community Moderator and the Weekly Business Report (Mondays). Anything an agent wants a person to look at appears under "Needs you". Rules live in `lib/agents/rules.ts` and `lib/course-agent-rules.ts` (tested in `tests/agents.test.mjs`, `tests/course-agent.test.mjs`); with `ANTHROPIC_API_KEY` set, the Course Review and Support agents also use AI, which can only make decisions stricter. The server's cron calls `/api/agents/run?tick=hourly` and `?tick=daily` with `Authorization: Bearer $CRON_SECRET` (`deploy-vps.sh` sets this up). Needs `supabase/migrations/0015_agents.sql`.

## Discount codes

Admin → Settings → **Discount codes**: create a code (e.g. `LAUNCH20`), set the percentage off (1–90%), and optionally which products it covers, start and end dates, a total usage limit and one use per learner. Learners enter it in the *Discount code* box at checkout, or you share `https://automancy.cc/checkout/self?code=LAUNCH20`, which fills it in. The server checks the code before sending the learner to Paystack, so the discount can't be faked. It doesn't stack with a friend's referral discount (the bigger one applies; the referrer still earns commission on what is paid), and on Pay in 3 it applies to every instalment. Uses are counted when a payment succeeds; switch a code off to stop it at once. A used code can't be deleted (it's kept for your records). Creator courses: a creator can switch on *Automancy promotions* in their studio, which lets platform-wide codes ("every creator course") or a code you make for that one course apply; creators can also make their own codes for their own courses. Codes are unique across the whole platform. The creator's 70% share is of what the learner actually pays. Needs migrations `0011_discount_codes.sql` and `0012_course_discounts.sql`.

## Going live with WhatsApp

Learners can take the course in WhatsApp (Account → Learn on WhatsApp): one card per message, quizzes as buttons or lists, missions sent to the AI reviewer, Sage with `HELP <question>`, and a reminder template when they go quiet. Progress is the same as the web course. Until the variables below are set, the account section says "coming soon" and the webhook returns 503. Details and every placeholder: `docs/placeholders/whatsapp.md`.

1. **Meta Business verification.** In Meta Business Suite (business.facebook.com) → Settings → Security Centre, verify the business that owns the number (Twellr Technology Solutions, the selling entity: CAC certificate, address, website on `automancy.cc`). Without it you're limited to a small number of conversations a day.
2. **A WhatsApp Business Platform number.** Use a number that is **not** registered on the WhatsApp or WhatsApp Business app (or delete that account first): once it's on the Cloud API it can't be used in the app. It must receive an SMS or voice call for the one-time code.
3. **Display name** "Automancy Academy": WhatsApp Manager → Phone numbers → submit the display name for approval (it must match the brand on your website).
4. **Meta app + Cloud API.** developers.facebook.com → Create app → type *Business* → add the **WhatsApp** product → link your WhatsApp Business Account and add the number. Note the **Phone number ID** (WhatsApp → API Setup) → `WHATSAPP_PHONE_NUMBER_ID`.
5. **Permanent token.** Business settings → Users → System users → add a system user (Admin) → assign the app and the WhatsApp Business Account (full control) → *Generate new token* with **whatsapp_business_messaging** and **whatsapp_business_management**, expiry *Never* → `WHATSAPP_TOKEN`. (The 24-hour token on the API Setup page is only for testing.)
6. **App secret.** App settings → Basic → App secret → `WHATSAPP_APP_SECRET` (used to check every webhook's `X-Hub-Signature-256`).
7. **Webhook.** WhatsApp → Configuration → Callback URL `https://automancy.cc/api/whatsapp/webhook`, Verify token = any long random string you also put in `WHATSAPP_VERIFY_TOKEN` (deploy with it first, then click *Verify and save*). Under Webhook fields, **subscribe to `messages`** (it carries both incoming messages and delivery statuses).
8. **Templates.** WhatsApp Manager → Message templates → create `lesson_reminder` (category **Utility**, language English `en`), suggested text below. Wait for approval before turning reminders on. If you name it differently, set `WHATSAPP_TEMPLATE_REMINDER`.
   > Hi! Your next Automancy Academy lesson is ready: {{1}}. Reply CONTINUE to pick up where you left off, or REMINDERS OFF to stop these reminders.

   Sample for {{1}}: `Lesson 3.4: Webhooks in n8n`. Optional quick-reply buttons: `Continue` and `Stop reminders` (the bot understands both). Meta may re-classify a reminder as Marketing if the wording sells; keep it factual. No other template is needed: linking and lessons are replies to the learner's own messages.
9. **Environment variables** (Firebase secrets / `apphosting.yaml`): `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_BUSINESS_NUMBER` (digits with country code, e.g. `2348012345678`; used for the wa.me link), `WHATSAPP_GRAPH_VERSION` (default `v21.0`; check the current version), `WHATSAPP_TEMPLATE_REMINDER` (default `lesson_reminder`), `CRON_SECRET` (a long random string; Vercel sends it to the cron route). Redeploy.
10. **Database:** run `supabase/migrations/0009_whatsapp.sql` and `0010_wa_media.sql` (a public `wa-media` bucket for lesson videos: MP4 only, 16 MB cap, not listable).
    **Lesson videos:** the 71 WhatsApp videos (55 walkthroughs, 16 clips; 720×1280, all under 8 MB) are rendered by `node scripts/render-whatsapp-videos.mjs` into `out/whatsapp-media/` (not committed; `--skip-existing` resumes, `--only <id>` re-renders one lesson). Host them in either place:
    - **Google Drive:** upload the folder, share every file as *Anyone with the link* (Viewer), make a CSV of `file name,share link` (one row per MP4) and run `node scripts/set-media-links.mjs links.csv`.
    - **Supabase Storage:** with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set, run `node scripts/upload-whatsapp-media.mjs` (`--dry-run` first).

    Either way, commit `data/whatsapp-media.json`, redeploy, then press **Admin → WhatsApp → Prepare videos now** (repeat until all are ready). The server downloads each video once, uploads it to WhatsApp's own media store and reuses that copy for about 28 days; the daily reminder job renews them. So Drive is hit about once a month per video, not once per learner. A video that isn't ready is replaced by its link (a Drive video by Drive's player link). Until links are set, the bot sends the YouTube or app link.
11. **Reminders:** a Cloud Scheduler job (see Deploy) calls `/api/whatsapp/reminders` daily at 07:30 UTC (08:30 Lagos); it also keeps lesson videos fresh. Test by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://automancy.cc/api/whatsapp/reminders`.
12. **Test:** link your own number from /account, send `MENU`, go through a lesson (text, video, quiz, task), then use Admin → WhatsApp → *Send a test message* and check delivery statuses and failures there.

**Pricing (check Meta's current rates before launch):** since 1 October 2026 each business number gets 1,000 free-form (service) replies a month free, then they are charged; template messages (the reminder) are charged per message delivered at the Utility rate for Nigeria. Every message is logged in `wa_messages` with a `cost_category`, and Admin → WhatsApp shows messages in/out and reminders per day; WhatsApp Manager → Insights shows the real bill. Rules the bot follows: it only replies to learners' messages (inside the 24-hour window), sends at most two messages per incoming message, never messages after STOP, and sends at most one reminder per learner every three days (max 500 a run).

## Updating the course

The course itself (lessons, labs, templates, walkthroughs) lives in `course/` and is a single-page app built by `course/build.py`.

**Track 7 (CRM Implementation specialisation)** lives in the same course (`course/src/modules/7-*.html`, `7-9-boss.html`, sheets `7-*.json`, `B7.json`) but is a separate paid product (`crmspec` in `lib/pricing.ts`, ₦25,000). `scripts/sync-course.mjs` puts its items under `spec.crmspec` in `course-build/index.json`, so they never count towards the main course's progress, pace plan or flagship certificate. `/learn` serves them only to learners with the `crmspec` enrolment; finishing all seven lessons with Boss 7 accepted adds the specialisation to the learner's Automancy Academy Certificate. It has no WhatsApp scripts or walkthrough videos yet.

```bash
# after changing anything in course/src:
npm run course:sync                     # rebuilds course-build/ (what /learn serves)
npm run review:data                     # rebuilds data/ (what the AI reviewer marks against)
python3 course/build.py                 # optional: rebuilds the stand-alone preview course/flowforge.html
```
Commit `course-build/` and `data/`; they are deployed as files.

## How it fits together

| Area | Routes | Code |
|---|---|---|
| Public site | `/`, `/pricing`, `/careers`, `/legal/*`, `/verify/*`, `/hire`, `/courses`, `/teach` | `app/(site)/…`, `components/landing` |
| Accounts | `/signup`, `/login`, `/forgot-password`, `/reset-password`, `/auth/callback`, `/account` | `lib/actions/auth.ts`, `lib/actions/account.ts` |
| Course | `/learn` (full-screen course; paid lessons are never sent to non-paying learners) | `app/learn/route.ts`, `lib/learn.ts`, `course-build/`, `course-addons/` |
| Progress | `PUT /api/progress` | `app/api/progress` |
| Payments | `/checkout/[product]`, `/checkout/callback`, `/api/paystack/webhook`, `/earn` | `lib/paystack.ts`, `lib/money.ts`, `lib/referrals.ts`, `lib/actions/payments.ts` |
| AI reviewer and certificates | `/api/review`, `/account#certificate`, `/verify/[id]` | `lib/reviewer*.ts`, `lib/certificate.ts`, `course-addons/review.js`, `data/` |
| Voice, Story Mode, Sage | `/api/tts`, `/api/tts/lesson`, `/audio`, `/api/assistant` | `lib/tts.ts`, `lib/assistant.ts`, `course-addons/voice.js`, `course-addons/assistant.js` |
| Community | `/community`, `/community/challenges`, `/leaderboard`, `/hire/profile`, `/api/community/*` | `lib/actions/community.ts` |
| Creator marketplace | `/teach`, `/teach/standards` (standards, requirements, specs, formatting), `/teach/apply`, `/teach/studio`, `/admin/courses` (review with the standards checklist), `/courses/[slug]`, `/courses/[slug]/learn/[lessonId]` | `lib/marketplace.ts`, `lib/actions/marketplace.ts`; the standards list is `STANDARDS` in `app/(site)/courses/_lib/core.ts` (also copied in `course/src/market.js` for the prototype) |
| WhatsApp learning | `/api/whatsapp/webhook`, `/api/whatsapp/reminders` (cron), `/account#whatsapp`, `/admin/whatsapp` | `lib/whatsapp/*`, `lib/actions/whatsapp.ts`, `components/account/WhatsApp.tsx`, `data/whatsapp/` |
| Admin | `/admin` (overview), learners, payments, refunds, referrals, AI reviews, certificates, community, hire, creator courses, lesson audio, feedback, settings, CSV export | `app/(site)/admin/**`, `app/api/admin/export` |
| Database | 9 migrations with row-level security on every table | `supabase/migrations/` |

Conventions for anyone changing the code: `docs/CONVENTIONS.md`.

## Security notes
- Never commit `.env.local` (it's in `.gitignore`). Keep `SUPABASE_SERVICE_ROLE_KEY`, `PAYSTACK_SECRET_KEY`, `ANTHROPIC_API_KEY` and `AZURE_SPEECH_KEY` server-side only (no `NEXT_PUBLIC_` prefix).
- Payments are granted only after the Paystack signature check and a server-side re-verification of the transaction.
- Learners can't change their role, enrollments, marks or certificates; the database enforces this with row-level security and triggers.
- Learner submissions and questions are scanned for keys and personal data before they're stored or sent to the AI.

## Known limits (v1)
- Payouts (referrers and creators) are paid by hand and marked paid in admin.
- XP and lesson completion come from the course in the browser (capped and validated on the server); missions, bosses and certificates are decided on the server.
- WhatsApp: only text, buttons, lists and video are used; voice notes aren't understood, and images/documents sent as mission evidence are stored as Meta media ids (not downloaded) for a person to spot-check.
