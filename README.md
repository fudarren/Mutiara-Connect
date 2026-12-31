<p align="center">
  <img src="public/Mutiara-Connect-Logo.png" width="180" alt="Mutiara Connect logo">
</p>

# Mutiara Connect

Mutiara Connect is a community portal for the **Penang LRT Mutiara Line**. Residents can check where construction affects their journey, follow road diversions and report issues to the project team.

**[Open the portal](https://mutiara-connect.vercel.app/)** · [Explore the construction map](https://mutiara-connect.vercel.app/projects) · [Open @MutiaraConnectBot](https://t.me/MutiaraConnectBot)

[Getting started](#getting-started) · [Testing](#testing) · [Telegram bot](#telegram-bot) · [Vercel deployment](#vercel-deployment) · [Repository structure](#repository-structure)

## Features

| Who | What they can do |
| --- | --- |
| Guests | Explore the interactive construction map, view project details, read news and browse public announcements. |
| Residents | Submit complaints or feedback with an optional photo, track reports by reference number, review report history and manage web alerts. |
| Staff | Review and assign reports, update their status, publish or archive construction updates and post announcements. |

### How notifications work

The portal loads existing notifications silently, then listens for changes through Supabase Realtime. It refreshes on focus and every 30 seconds while visible. Urgent alerts stay until dismissed or read. Other pop-ups last five seconds. Dismissing a pop-up keeps it unread.

| Event | Pop-up | Push default | Telegram default |
| --- | --- | --- | --- |
| Urgent publication or escalation | Red, persistent | On | On |
| Published construction | Blue | On | Off |
| Start date, end date or working hours changed | Blue | Off | Off |
| Construction marked Completed | Green | Off | Off |
| Report submitted | Green | Unavailable | Unavailable |
| Report status changed | Blue | On | On |
| Report resolved | Green | On | On |
| General announcement | Blue | Off | Off |

Staff mark disruptions urgent using the urgent flag or announcement severity. A normal road closure uses the regular publication rules. Changes to a published site's schedule are routine unless the same edit escalates it to urgent. Completion is triggered by the status change, including after the end date. Submission and status alerts go only to the report owner. Assigning a staff member alone does not send an alert.

External channels require opt-in. In **Notification Preferences**, enable Web Push on each device or link a private Telegram chat and enable Telegram alerts. Save event choices separately. The reporting-link setting only controls the card on the feedback page. Quiet hours defer routine external messages from 10 pm until 7 am Malaysia time. In-app notices and urgent alerts remain immediate. Signing out unsubscribes the current browser.

### Activate live notifications

1. Apply [the live notifications migration](supabase/migrations/20261231000000_live_notifications.sql) after the previous migrations **before deploying this client**. Check that Supabase Realtime includes `Notification` and `UserNotification`. The migration adds both when the publication exists.
2. Complete the Telegram database secret and bot token setup below. The delivery worker uses the same server credential and publishable Supabase key as the bot. It can run alongside the webhook.
3. Set `APP_URL` to the public HTTPS origin, e.g. `https://mutiara-connect.vercel.app`. Set `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` to a matching, stable Web Push key pair. Generate a pair only for a new environment with `npx --no-install web-push generate-vapid-keys`. Keep the private key on the server. Set the public key before building the web client. Changing keys requires resubscribing devices.
4. Choose one delivery method.
   - **Hosted** — Set a random server-only `CRON_SECRET` in Vercel and deploy with the variables above. Enable Supabase Cron and pg_net. In Supabase Vault, create `notification_url` with the full HTTPS URL ending in `/api/notifications/dispatch` and `notification_secret` with the same raw value as `CRON_SECRET`. Run [schedule-alerts.sql](supabase/scripts/schedule-alerts.sql) in the SQL editor. It checks for pending jobs every ten seconds. To stop, run `select cron.unschedule('dispatch-mutiara-alerts');`.
   - **Local or dedicated worker** — Run `npm run notifications:worker` alongside the app. It checks the queue every five seconds. Add `-- --once` to process one batch. This sends real messages to opted-in recipients in the configured database.
5. Test with a separate resident and staff account in a staging project. Use HTTPS or localhost and allow browser notifications. On iPhone, install the site on the Home Screen first. Publish a test urgent notice, then change a test report's status. Verify the notification centre, browser, linked chat and absence of the private report on another resident's account.

The private job queue retries transient failures up to five attempts. A sent job means the external service accepted the message. A worker interruption after sending and before recording success can cause a duplicate. Inspect totals with `select state, count(*) from mutiara_private.notification_job group by state;`.

## Technology

| Area | Tools |
| --- | --- |
| Web application | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4 |
| Maps and visualisation | Leaflet, Three.js |
| Data and authentication | Supabase Auth, PostgreSQL, Supabase Storage |
| Hosting and messaging | Vercel, Node.js, Telegram Bot API |
| Testing and quality | Node.js test runner, PGlite, ESLint |

## Getting started

Use **Node.js 24**, npm and a Supabase project with Auth, PostgreSQL and Storage. The Telegram bot is optional.

### 1. Clone the repository

```bash
git clone https://github.com/fudarren/Mutiara-Connect.git
cd Mutiara-Connect
npm ci
```

### 2. Prepare Supabase

1. For a **new project**, run the SQL files in [supabase/migrations](supabase/migrations) in ascending filename order. Start with the [base schema](supabase/migrations/20261212000000_mutiara_connect_schema.sql) before creating Auth users.
2. Enable email and password registration in Supabase Auth. Keep **Confirm email** enabled for email verification.
3. For a dedicated development project, set the Auth Site URL to `http://localhost:3000`. For shared projects, keep the production Site URL. Add `http://localhost:3000/login` to the allowed [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

> [!IMPORTANT]
> For an existing database, check its migration history and apply only missing changes. If the base schema was installed manually, confirm that it matches version `20261212000000` and reconcile the migration history before pushing further migrations. Do not rerun the base schema.

### 3. Configure the environment

Create `.env.local` in the repository root and replace the placeholders with values from your Supabase project.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

Keep `.env.local` out of Git. Values prefixed with `NEXT_PUBLIC_` are available to the browser. Use the publishable key here and keep all private keys and bot credentials server-side.

### 4. Start the application

```bash
npm run dev
```

Open [localhost:3000](http://localhost:3000). Choose **Continue as guest** to browse, or [create a resident account](http://localhost:3000/register). If email confirmation is enabled, follow the link in your inbox to finish registration.

The signup trigger creates a resident profile and notification preferences. Staff access requires a separately provisioned staff account. Both roles use the [same sign-in page](http://localhost:3000/login).

### 5. Explore the portal

| Area | Routes |
| --- | --- |
| Home and project information | `/`, `/about` |
| Construction map and details | `/projects`, `/projects/[id]` |
| News and articles | `/news`, `/news/[id]` |
| Registration and sign-in | `/register`, `/login` |
| Report submission and tracking | `/feedback` |
| Web alerts and settings | `/notification`, `/notification-preferences` |
| Staff dashboard | `/admin`, `/admin/complaints`, `/admin/updates`, `/admin/announcements` |

<details>
<summary>Optional import of construction notices</summary>

To load the five bundled notices, run the [import generator](supabase/scripts/import-construction-notices.mjs) with the email of an active administrator in your database.

```bash
node supabase/scripts/import-construction-notices.mjs admin@example.com
```

Review the generated SQL before running it in the Supabase SQL Editor. The import preserves existing public links and skips notices whose slugs already exist.

</details>

## Testing

| Command | Purpose |
| --- | --- |
| `npm run lint` | Check the code with ESLint. |
| `npx tsc --noEmit` | Check TypeScript types. |
| `npm run test:notifications` | Test resident profile creation, notifications, read receipts and Telegram link preferences in memory. |
| `node --test tests/constructionValidation.test.mjs` | Check construction input validation. |
| `npm run test:telegram` | Test conversations, permissions, webhook authentication and delivery retries locally. |
| `npm run build` | Create a production build. |
| `npm start` | Serve the production build locally. |

The notification suite uses PGlite with simulated Auth users and the project's database triggers and policies. It needs no Supabase credentials. Run standalone [SQL permission tests](tests) only against a disposable database with the required migrations.

## Telegram bot

### Link a resident account

1. Sign in to the portal and open [Notification Preferences](https://mutiara-connect.vercel.app/notification-preferences).
2. Turn on **Enable Telegram link** and select **Save Preferences**.
3. Open [Report Issue](https://mutiara-connect.vercel.app/feedback) and select **Connect Telegram**.
4. Send the one-time code in a private chat with [@MutiaraConnectBot](https://t.me/MutiaraConnectBot) within 10 minutes.

The preference controls whether the connection card appears. To unlink an account, select **Disconnect** on the card. Reports submitted through either channel appear in the same report history.

| Command | Action |
| --- | --- |
| `/start` | Show linking instructions or the main menu. |
| `/report` | Submit a complaint or feedback with an optional photo. |
| `/myreports` | Show the five most recent reports. |
| `/track` | Check a report by reference number. |
| `/cancel` | Cancel an unfinished report. |
| `/help` | List available commands. |

### Where Telegram data lives

In the Supabase Table Editor, use the schema selector to switch between `public` and `mutiara_private`. The private tables are for application use and maintenance.

| Table | What it stores |
| --- | --- |
| `public.User` | Account connection state in `isTelegramLinked`, plus `telegramChatId` and `telegramUserName`. |
| `public.NotificationPreference` | The resident's `telegramEnabled` setting for the connection card. |
| `public.Complaint` | Submitted reports and their current `status`. Filter by `submissionChannel = 'telegram'` to find bot submissions. |
| `mutiara_private.TelegramSession` | The current step and draft in `session_data`, the last processed update, pending replies and expiry time. |
| `mutiara_private.TelegramLinkCode` | Short-lived, single-use account linking codes. |
| `mutiara_private.TelegramBotSecret` | The hash used to verify the bot's database credential. |

Drafts expire after 24 hours of inactivity. Subsequent webhook traffic removes expired rows. Submitting or cancelling a report clears the draft, so a session row can remain with empty `session_data`. Disconnecting the account removes its session. Submitted reports remain in `public.Complaint`.

Web uploads use the private `complaint-photos` bucket. Telegram photos stay on Telegram. The [photo route](app/api/complaints/%5Bid%5D/photo/route.ts) retrieves them for the submitting resident and authorised staff.

### Set up the Telegram webhook

Apply the [webhook session migration](supabase/migrations/20261230010000_telegram_webhook_sessions.sql) after the existing Telegram migrations. Skip migrations already applied. No separate worker is required.

1. Set `TELEGRAM_BOT_URL` in [lib/supabase/telegram.ts](lib/supabase/telegram.ts) to your bot's public link.
2. Add the following private values to `.env.local` alongside the Supabase settings. Get the token from [BotFather](https://t.me/BotFather). Reuse the existing database secret if available. Generate each missing secret separately with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.

   ```dotenv
   TELEGRAM_BOT_TOKEN=your-bot-token
   TELEGRAM_BOT_DB_SECRET=your-random-secret
   TELEGRAM_WEBHOOK_SECRET=another-independent-random-secret
   ```

3. For a new database secret only, generate its SHA-256 hash locally. Skip steps 3 and 4 if this secret is already registered.

   ```bash
   node --env-file=.env.local -e "console.log(require('node:crypto').createHash('sha256').update(process.env.TELEGRAM_BOT_DB_SECRET).digest('hex'))"
   ```

4. Replace the placeholder with the resulting hexadecimal hash and run this statement once in the Supabase SQL Editor.

   ```sql
   INSERT INTO mutiara_private."TelegramBotSecret" ("secretHash")
   VALUES ('your-sha256-hex-hash');
   ```

5. Add all three private variables to Vercel's **Production** environment. Use the same values as the local file, including the original database secret. Deploy the app with the new route. Never prefix bot secrets with `NEXT_PUBLIC_`.
6. Stop any polling process. From the repository root, replace the example origin with your stable production URL and run these commands once.

   ```bash
   npm run telegram:webhook -- set https://your-site.vercel.app
   npm run telegram:webhook -- status
   ```

   The setup command checks the deployed route, database access and bot identity before registering the webhook. Telegram must be able to reach the HTTPS endpoint without a login or redirect. Re-register after changing the domain or webhook secret.

7. Send `/help`, link a test resident and use `/report` followed by `/cancel` to check the flow without submitting a report.

### Check delivery and switch to local polling

Telegram maintains the webhook registration. From a configured checkout, run `npm run telegram:webhook -- status` to see the registered URL, pending update count and last reported delivery error. For the live portal, the expected URL is `https://mutiara-connect.vercel.app/api/telegram/webhook`. Send `/help` to verify a reply end to end.

The webhook saves replies before sending them. A retry can repeat a reply if Telegram received it before the database recorded delivery. The report ID protects against duplicate submissions.

> [!WARNING]
> Use a separate bot for local development when possible. Running `npm run telegram:webhook -- remove` disconnects the configured bot from the deployed site. To switch deliberately, remove the webhook, then run `npm run telegram:bot`. Polling keeps drafts in memory. Stop polling and repeat step 6 above to restore webhook delivery.

## Vercel deployment

The [live portal](https://mutiara-connect.vercel.app/) and [Telegram webhook](app/api/telegram/webhook/route.ts) share one Next.js deployment. A push or merge to `main` triggers a production build. Supabase migrations are applied separately. Routine code deployments keep the existing webhook registration.

### Deploy your own instance

1. Prepare a production Supabase project and apply any pending migrations.
2. Import your GitHub repository using the [Next.js preset on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs).
3. Configure the two public Supabase [environment variables](https://vercel.com/docs/environment-variables) and, for Telegram reporting, the three server-side bot variables.
4. Deploy the app. Set the Supabase Auth Site URL to your production origin and allow the production `/login` redirect.
5. If using Telegram, [register the webhook](#set-up-the-telegram-webhook) on your production domain.
6. Verify registration, email confirmation, sign-in, the map and report tracking on the deployed site.

## Repository structure

```text
app/                  Pages, layouts and API routes
components/           Shared UI and feature components
lib/                  Session handling, business logic and data access
  supabase/           Supabase clients and queries
  telegram-bot/       Webhook, conversation flow and optional local polling
public/               Images, icons and static assets
styles/               Shared, sign-in and staff stylesheets
supabase/
  migrations/         Base schema and ordered database changes
  scripts/            One-time data import tools
tests/                Node.js tests and SQL permission checks
```
