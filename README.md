<p align="center">
  <img src="public/Mutiara-Connect-Logo.png" width="180" alt="Mutiara Connect logo">
</p>

# Mutiara Connect

Mutiara Connect helps residents follow construction along the **Penang LRT Mutiara Line**, plan around road closures and report issues to the project team.

**[Open Mutiara Connect](https://mutiara-connect.vercel.app/)** · [Construction map](https://mutiara-connect.vercel.app/projects) · [Latest news](https://mutiara-connect.vercel.app/news) · [Telegram bot](https://t.me/MutiaraConnectBot)

The public portal runs in your browser. You can explore the map, read news and view public notices without an account or installation.

[Features](#features) · [Notifications](#notifications) · [Telegram bot](#telegram-bot) · [Local development](#local-development) · [Testing](#testing) · [Repository structure](#repository-structure)

## Features

| Access | What you can do |
| --- | --- |
| Guest | Explore the [construction map](https://mutiara-connect.vercel.app/projects), check affected roads and working hours, and read [public notices](https://mutiara-connect.vercel.app/notification). |
| Resident | [Submit and track reports](https://mutiara-connect.vercel.app/feedback), attach a photo, review your report history and [manage alerts](https://mutiara-connect.vercel.app/notification-preferences). |
| Authorised staff | Use the [staff dashboard](https://mutiara-connect.vercel.app/admin) to assign reports, update their status, manage construction projects and publish announcements. |

[Create a resident account](https://mutiara-connect.vercel.app/register) or [sign in](https://mutiara-connect.vercel.app/login) to report an issue. Keep the reference number to track progress on the portal or through Telegram. Staff access requires a separately provisioned account.

## Notifications

Open the bell to preview the three most recent unread notifications. The [Notifications page](https://mutiara-connect.vercel.app/notification) lets you search, filter, mark items as read and remove individual notices. You can undo a removal for six seconds. Signed-in users’ removals sync across devices. Guest removals stay in the current browser.

Urgent pop-ups stay visible until you dismiss them or read the notice. Other pop-ups close after five seconds. Closing a pop-up leaves the notice unread.

In [Notification Preferences](https://mutiara-connect.vercel.app/notification-preferences), enable **Web Push** on each device or [link Telegram](#telegram-bot). Choose the events you want and select **Save Preferences**. The defaults below apply once you enable each channel.

| Event | In-app pop-up | Web Push | Telegram |
| --- | --- | --- | --- |
| Urgent alert | Persistent | On | On |
| New construction | 5 seconds | On | Off |
| Schedule change | 5 seconds | Off | Off |
| Construction completed | 5 seconds | Off | Off |
| Report submitted | 5 seconds | Unavailable | Unavailable |
| Report status changed | 5 seconds | On | On |
| Report resolved | 5 seconds | On | On |
| General announcement | 5 seconds | Off | Off |

Only the report owner receives report notifications. **Quiet Hours** holds routine Web Push and Telegram alerts from 10 pm to 7 am Malaysia time. Urgent alerts and in-app notifications remain active.

## Telegram bot

1. Sign in and open [Notification Preferences](https://mutiara-connect.vercel.app/notification-preferences).
2. Under **Telegram Link**, select **Connect Telegram**.
3. Open [@MutiaraConnectBot](https://t.me/MutiaraConnectBot), press **Start** and send the one-time code in a private chat within 10 minutes.
4. Return to the portal and select **Check connection** if needed. To receive messages about selected events, turn on **Telegram alerts** and select **Save Preferences**.

Reports submitted through Telegram and the portal share the same history. **Show reporting link** controls the shortcut on the report page. You can unlink your account with **Disconnect**.

| Command | Action |
| --- | --- |
| `/start` | Show linking instructions or the main menu. |
| `/report` | Submit a complaint or feedback with an optional photo. |
| `/myreports` | Show the five most recent reports. |
| `/track` | Check a report by reference number. |
| `/cancel` | Cancel an unfinished report. |
| `/help` | List available commands. |

## Technology

| Area | Tools |
| --- | --- |
| Web application | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4 |
| Maps and visualisation | Leaflet, Three.js |
| Data and authentication | Supabase Auth, PostgreSQL, Supabase Storage |
| Notifications | Supabase Realtime, Supabase Cron, Web Push, Telegram Bot API |
| Hosting and runtime | Vercel, Node.js |
| Testing and quality | Node.js test runner, PGlite, ESLint |

## Local development

These instructions are for contributors running a local copy. Use **Node.js 24**, npm and a development Supabase project with Auth, PostgreSQL and Storage.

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

Open [the local portal](http://localhost:3000) to browse as a guest or register a test resident. If email confirmation is enabled, follow the link in your inbox to finish registration.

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
| `npm run test:notifications` | Test notification delivery, read receipts, removal, undo and account isolation in memory. |
| `node --test tests/constructionValidation.test.mjs` | Check construction input validation. |
| `npm run test:telegram` | Test conversations, permissions, webhook authentication and delivery retries locally. |
| `npm run build` | Create a production build. |
| `npm start` | Serve the production build locally. |

The notification suite uses PGlite with simulated Auth users and the project's database triggers and policies. It needs no Supabase credentials. Run standalone [SQL permission tests](tests) only against a disposable database with the required migrations.

## Deployment

The public portal and Telegram webhook share a Vercel deployment. Supabase migrations are managed separately.

<details>
<summary>Deploy a separate instance on Vercel</summary>

1. Prepare a production Supabase project and apply any pending migrations.
2. Import your GitHub repository using the [Next.js preset on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs).
3. Set both public Supabase [environment variables](https://vercel.com/docs/environment-variables) for each environment you build, including Preview.
4. Deploy the app. Set the Supabase Auth Site URL to your production origin and allow the production `/login` redirect.
5. If using Telegram, follow the webhook instructions below on your production domain.
6. Verify registration, email confirmation, sign-in, the map and report tracking on the deployed site.

</details>

<details>
<summary>Configure a separate Telegram bot and webhook</summary>

### Where Telegram data lives

In the Supabase Table Editor, use the schema selector to switch between `public` and `mutiara_private`. The private tables are for application use and maintenance.

| Table | What it stores |
| --- | --- |
| `public.User` | Account connection state in `isTelegramLinked`, plus `telegramChatId` and `telegramUserName`. |
| `public.NotificationPreference` | Reporting shortcut visibility, Telegram alert preferences and selected events. |
| `public.Complaint` | Submitted reports and their current `status`. Filter by `submissionChannel = 'telegram'` to find bot submissions. |
| `mutiara_private.TelegramSession` | The current step and draft in `session_data`, the last processed update, pending replies and expiry time. |
| `mutiara_private.TelegramLinkCode` | Short-lived, single-use account linking codes. |
| `mutiara_private.TelegramBotSecret` | The hash used to verify the bot's database credential. |

Drafts expire after 24 hours of inactivity. Subsequent webhook traffic removes expired rows. Submitting or cancelling a report clears the draft, so a session row can remain with empty `session_data`. Disconnecting the account removes its session. Submitted reports remain in `public.Complaint`.

Web uploads use the private `complaint-photos` bucket. Telegram photos stay on Telegram. The [photo route](app/api/complaints/%5Bid%5D/photo/route.ts) retrieves them for the submitting resident and authorised staff.

### Set up the Telegram webhook

Apply the [webhook session migration](supabase/migrations/20261230010000_telegram_webhook_sessions.sql) after the existing Telegram migrations. Skip migrations already applied.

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

Telegram maintains the webhook registration. From a configured checkout, run `npm run telegram:webhook -- status` to see the registered URL, pending update count and last reported delivery error. Send `/help` to verify a reply end to end.

The webhook saves replies before sending them. A retry can repeat a reply if Telegram received it before the database recorded delivery. The report ID protects against duplicate submissions.

> [!WARNING]
> Use a separate bot for local development when possible. Running `npm run telegram:webhook -- remove` disconnects the configured bot from the deployed site. To switch deliberately, remove the webhook, then run `npm run telegram:bot`. Polling keeps drafts in memory. Stop polling and repeat step 6 above to restore webhook delivery.

</details>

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
  scripts/            Data import, scheduling and diagnostic scripts
tests/                Node.js tests and SQL permission checks
```
