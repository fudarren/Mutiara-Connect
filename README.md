# Mutiara-Connect

Mutiara-Connect is a community portal for tracking construction news,
project updates, road diversions, and public notifications related to the
Penang LRT development.

## Project goals

- Provide construction updates through an interactive map.
- Enable submission and tracking of public complaints.
- Deliver timely notifications on construction updates and disruptions.
- Support construction information and complaint management.

## Tech stack

- Next.js 16 with the App Router
- React 19
- TypeScript
- Tailwind CSS 4
- ESLint
- Leaflet for interactive construction maps

## Project structure

```text
app/                           App Router layouts, pages, loading, and error states
app/news/                      News listing and dynamic news detail pages
app/projects/                  Construction map and dynamic construction details
app/feedback/                  Community complaints and feedback centre
app/notification/              Notification centre
app/notification-preferences/  Notification preferences page
app/admin/(dashboard)/         Staff overview, complaints, updates, and announcements
app/login/                     Shared public and administrator sign-in
app/api/news/                  News Route Handler API endpoint
components/                    Reusable UI, shell, navigation, feedback, and map components
lib/                           Local construction, feedback, news, admin, and store helpers
styles/                        Global Tailwind and admin CSS entry points
telegram-bot/bot.mjs           Standalone Telegram polling bot with mock reporting flows
public/                        Static icons, logos, and image assets
```

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Portal homepage and latest updates |
| `/news` | Construction news listing |
| `/news/[id]` | Individual news update |
| `/projects` | Interactive construction map and project list |
| `/projects/[id]` | Individual construction update details |
| `/feedback` | Community complaints, feedback, status tracking, and report history |
| `/notification` | Notification centre with search and filters |
| `/notification-preferences` | In-app and Telegram notification settings |
| `/about` | Portal information |
| `/admin` | Admin and management dashboard overview |
| `/admin/complaints` | Review, update and assign complaints |
| `/admin/updates` | Create, edit and remove construction updates |
| `/admin/announcements` | Publish and review announcements |
| `/login` | Sign-in screen for both roles |
| `/admin/login` | Redirect to the shared sign-in screen |
| `/admin/construction` | Legacy staff construction management page |
| `/api/news` | News API Route Handler |

## Getting started

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Community feedback module

A signed-in resident can submit a complaint or feedback at `/feedback`.
Supabase stores the report and issues a reference number. Residents can track
their own reports and see updated statuses after refresh. The selected location
is previewed on the map. Evidence uploads are not yet supported.

## Telegram mock bot

The project also includes a separate native Node.js polling bot under
`telegram-bot/bot.mjs`. It is not connected to the website or a backend yet.
The bot keeps mock reports in memory and supports:

- `/start` with a mock linking-code step; any non-empty code is accepted.
- `/report` for complaint or feedback submission.
- Category and mock location selection, including a mock “near me” option.
- Optional Telegram image upload or skipping the image.
- `/track` to check a report reference number.
- `/myreports` to list reports submitted by the current Telegram chat.
- `/cancel` and `/help`.

The bot token must remain local and must never be committed:

PowerShell:

```powershell
$env:TELEGRAM_BOT_TOKEN = "YOUR_ROTATED_BOT_TOKEN"
npm run telegram:bot
```

Command Prompt:

```bat
set TELEGRAM_BOT_TOKEN=YOUR_ROTATED_BOT_TOKEN
npm run telegram:bot
```

The bot uses long polling and must be running in a terminal to respond. Its
mock data resets when the process stops. Future backend integration can replace
the mock linking, report storage, tracking, and Telegram notification logic.

## Responsive navigation and notifications

- Desktop uses a fixed left navigation sidebar.
- Mobile uses a right-side sliding navigation drawer with labelled menu items.
- The header notification bell opens a popover containing all unread alerts.
- Notification cards and alert actions link to their related construction detail
  pages.
- The community footer includes the project logo and grouped links to existing
  portal pages. It is hidden on mobile to preserve space. The admin portal uses
  a compact matching footer that remains visible on mobile.

Development access also supports `127.0.0.1` and `127.0.0.2`. These loopback
hosts are explicitly allowed for Next.js dev resources, including hot reload;
other cross-origin hosts remain blocked. Restart the development server after
changing `allowedDevOrigins` in [next.config.ts](./next.config.ts).

## Verification commands

```bash
npm run lint
npm run build
```

## Admin and management dashboard

Guests can browse the community homepage, construction map and detail pages,
news, and notifications without signing in. `/login` also offers **Continue
as guest**. Guest headers and mobile menus show **Sign in** instead of Sign out.

Complaint/feedback submission at `/feedback` and notification preferences at
`/notification-preferences` require sign-in. Direct visits and navigation links
show a sign-in prompt for guests, and the forms and Telegram linking controls
are not mounted. After signing in from that prompt, the user returns to the
requested page. Return destinations are limited to these two internal routes.
Signed-out visits to `/admin` routes are still redirected to `/login`.

Sign in using an existing Supabase Auth account. Residents land on `/`.
Active staff with an Administrator, Authority officer, or Project officer role
land on `/admin`. Only these staff see the Staff navigation and can open admin routes,
including the legacy construction management page. A public user who enters
an admin URL is sent to `/`. Sign-out is available in the public header,
mobile menu, and admin sidebar, returning to `/login`. The visitor can then
continue browsing as a guest.

Supabase Auth uses cookies. Admin routes verify the account server-side.
Complaint access is also enforced in Postgres. Residents can submit and view
their own reports. Active staff can read the queue and assign or update reports.
Both staff construction editors and the public map use the same mapped
Supabase records. Drafts are visible to staff only. Removing an update archives
it and hides it from the public without deleting the database record or its
notification links. Existing records without map geometry remain in Supabase
but are not displayed by the map or the mapped-entry editors.

Announcements appear in the web notification feed for guests and signed-in
users until expiry. Signed-in users can mark them as read. Publishing does not
send a Telegram message or contact individual residents.

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in
`.env.local`. On a new disposable database only, apply
[the base schema](scripts/mutiara_connect_schema.sql), then apply the files in
[supabase/migrations](supabase/migrations) in filename order. For an existing
project, confirm the baseline and run only the unapplied migrations. Use
[the complaint checks](tests/complaintPermissions.sql) and
[the publication checks](tests/publicationPermissions.sql) on a disposable database.

To preserve the public links for the five sourced notices, generate the
one-time import with `node scripts\import-construction-notices.mjs <staff-email>`
on Node.js 24 and run the reviewed output in Supabase SQL Editor. Use an active
administrator's email. The import skips existing slugs and does not import the
older browser-only fixtures.

For a walkthrough:

1. As a resident, submit a report at `/feedback` and keep its reference number.
2. As staff, open **Complaints**, search for that reference, assign the report and
   change its status. Check the overview count, then sign back in as the resident
   and confirm the status by tracking that reference.
3. Open **Construction updates** and create an update. Edit it, cancel a
   removal, and then confirm removal.
4. Open **Announcements**, publish an Urgent announcement, and find it in
   the list. Refresh to check persistence.

Complaint assignment and construction edits do not send notifications.

## Current status

The feedback page includes a separate frontend-only Telegram linking mock that
generates a six-digit code for the future website integration. It does not
contact the standalone Telegram bot or perform an account connection.
