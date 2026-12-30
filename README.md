<p align="center">
  <img src="public/penang-lrt.png" width="400" alt="Illustration of an LRT train passing George Town shophouses and Penang Bridge">
</p>

# Mutiara Connect

Mutiara Connect is a community portal for the **Penang LRT Mutiara Line**. Residents can check where construction affects their journey, follow road diversions and report issues to the project team.

**Deployment status** — Vercel deployment is planned. The setup below runs the portal locally.

[Getting started](#getting-started) · [Testing](#testing) · [Telegram bot](#telegram-bot) · [Vercel deployment](#vercel-deployment) · [Repository structure](#repository-structure)

## Features

| Who | What they can do |
| --- | --- |
| Guests | Explore the interactive construction map, view project details, read news and browse public announcements. |
| Residents | Submit complaints or feedback with an optional photo, track reports by reference number, review report history and manage web alerts. |
| Staff | Review and assign reports, update their status, publish or archive construction updates and post announcements. |

### How notifications work

Publishing a mapped construction entry that has not ended creates a web notification linked to the project. Residents receive routine or urgent alerts according to their preferences. The alert expires after the final day of work in Malaysia time. Editing or republishing the entry while the alert is active does not create a duplicate.

Announcements appear in the public feed until they expire. Signed-in users can mark them as read. Complaint assignment does not send an alert. The optional Telegram bot supports reporting and tracking only.

## Technology

| Area | Tools |
| --- | --- |
| Web application | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4 |
| Maps and visualisation | Leaflet, Three.js |
| Data and authentication | Supabase Auth, PostgreSQL, Supabase Storage |
| Telegram integration | Node.js, Telegram Bot API |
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
3. For local development, set the Auth Site URL to `http://localhost:3000` and allow `http://localhost:3000/login` as a [redirect URL](https://supabase.com/docs/guides/auth/redirect-urls).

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
| `node --test tests/telegramConversation.test.mjs` | Check bot conversations without running the bot. |
| `npm run build` | Create a production build. |
| `npm start` | Serve the production build locally. |

The notification suite uses PGlite with simulated Auth users and the project's database triggers and policies. It needs no Supabase credentials. Run standalone [SQL permission tests](tests) only against a disposable database with the required migrations.

## Telegram bot

Residents can enable **Telegram Link** in **Notification Preferences**, save the change and select **Connect Telegram** on the **Report Issue** page. Send the one-time code to the configured bot within 10 minutes.

| Command | Action |
| --- | --- |
| `/report` | Submit a complaint or feedback with an optional photo. |
| `/myreports` | Show the five most recent reports. |
| `/track` | Check a report by reference number. |
| `/cancel` | Cancel an unfinished report. |
| `/help` | List available commands. |

<details>
<summary>Configure and run a bot for your own installation</summary>

1. Set `TELEGRAM_BOT_URL` in [lib/supabase/telegram.ts](lib/supabase/telegram.ts) to your bot's public link.
2. Add the following private values to `.env.local` alongside the Supabase settings. Use a long, randomly generated database secret.

   ```dotenv
   TELEGRAM_BOT_TOKEN=your-bot-token
   TELEGRAM_BOT_DB_SECRET=your-random-secret
   ```

3. Generate the database secret's SHA-256 hash locally.

   ```bash
   node --env-file=.env.local -e "console.log(require('node:crypto').createHash('sha256').update(process.env.TELEGRAM_BOT_DB_SECRET).digest('hex'))"
   ```

4. Replace the placeholder with the resulting hexadecimal hash and run this statement once in the Supabase SQL Editor.

   ```sql
   INSERT INTO mutiara_private."TelegramBotSecret" ("secretHash")
   VALUES ('your-sha256-hex-hash');
   ```

5. Run `npm run telegram:bot` in a separate terminal. Keep one instance running per bot token. Restarting the worker clears unfinished reports.

Web uploads are stored in the private `complaint-photos` bucket. Telegram photos remain on Telegram. The web server needs `TELEGRAM_BOT_TOKEN` to display those photos to the submitting resident and authorised staff.

</details>

## Vercel deployment

The web application is intended for [Next.js hosting on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs). The Telegram bot runs as a separate long-lived process.

- [ ] Prepare the production Supabase project and apply any pending migrations.
- [ ] Import the GitHub repository into Vercel using the Next.js preset.
- [ ] Configure the two public Supabase [environment variables](https://vercel.com/docs/environment-variables) for the target environment. Add `TELEGRAM_BOT_TOKEN` only if the web app needs to display Telegram photos.
- [ ] Deploy the web application. Set the Supabase Auth Site URL to the production origin and allow the production `/login` redirect.
- [ ] Verify registration, email confirmation, sign-in, the map and report tracking on the deployed site.
- [ ] If Telegram reporting is enabled, host the polling worker separately with its own environment configuration.

## Repository structure

```text
app/                  Pages, layouts and API routes
components/           Shared UI and feature components
lib/                  Session handling, business logic and data access
  supabase/           Supabase clients and queries
  telegram-bot/       Polling worker and conversation flow
public/               Images, icons and static assets
styles/               Shared, sign-in and staff stylesheets
supabase/
  migrations/         Base schema and ordered database changes
  scripts/            One-time data import tools
tests/                Node.js tests and SQL permission checks
```
