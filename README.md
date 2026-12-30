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
app/register/                  Resident registration
app/api/news/                  News Route Handler API endpoint
components/                    Reusable UI, shell, navigation, feedback, and map components
lib/                           Local construction, feedback, news, admin, and store helpers
styles/                        Global Tailwind and admin CSS entry points
lib/telegram-bot/              Telegram bot for submitting and tracking reports
supabase/migrations/           Base schema and subsequent SQL migrations
supabase/scripts/              One-time data import tools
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
| `/register` | Create a resident account |
| `/admin/login` | Redirect to the shared sign-in screen |
| `/admin/construction` | Legacy staff construction management page |
| `/api/news` | News API Route Handler |
| `/api/construction` | Staff: create a construction entry (POST) |
| `/api/construction/[id]` | Staff: edit a construction entry (PATCH) |
| `/api/complaints/[id]/photo` | Photo evidence, for the resident who sent it and staff |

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
is previewed on the map. One optional photo can be attached to each report.

## Telegram bot

[@MutiaraConnectBot](https://t.me/MutiaraConnectBot) lets a resident submit
complaints and feedback and check their status. A complaint asks for its
type, location, description, optional photo and review. Feedback asks only for a
message, optional photo and review, and is saved as "General feedback". The report title is
taken from the start of the description. Reports go into the same
Supabase `Complaint` table as the website, with `submissionChannel` set to
`telegram`.

A resident opens `/feedback`, chooses **Connect Telegram**, copies the code and
sends it to the bot. The one-time code expires after 10 minutes.

| Command | Purpose |
| --- | --- |
| `/report` | Submit a complaint or feedback, with a location and optional photo |
| `/myreports` | List the five latest reports |
| `/track` | Check a report by reference number |
| `/cancel` | Stop the current report |
| `/help` | List the commands |

### Set up

1. Apply `supabase/migrations/20261227010000_connect_telegram_bot.sql`.
2. Add `TELEGRAM_BOT_TOKEN` and a long random `TELEGRAM_BOT_DB_SECRET` to
   `.env.local`. Never commit them or give them a `NEXT_PUBLIC_` prefix.
3. Register the secret once in the Supabase SQL Editor. Only its hash is stored:

   ```sql
   INSERT INTO mutiara_private."TelegramBotSecret"
   VALUES (encode(sha256('YOUR_TELEGRAM_BOT_DB_SECRET'), 'hex'));
   ```

4. Run `npm run telegram:bot` (Node.js 22.18 or later) and keep it running.
   Only one copy can run at a time.

The bot compares a shared location with the LRT stations, the line and the
published construction sites. The report records the nearest station and, for staff,
the closest works within 1 km. A location
more than 1 km away is refused. Telegram shares locations from phones only, so
coordinates copied from Google Maps are accepted too. After a refusal the resident can still choose a station.
The website form asks the same questions. Both use `lib/reporting.ts`.

An unfinished report is lost if the bot restarts. Bot photos stay on Telegram: the
database stores their file ID, and `/api/complaints/[id]/photo` shows them to
the resident who sent them and to staff. That route needs `TELEGRAM_BOT_TOKEN`
on the web server. Photos added on the website are resized to JPEG and kept in
the private `complaint-photos` bucket created by
`supabase/migrations/20261227020000_store_complaint_photos.sql`; the same route
shows them. The bot does not send status notifications yet.

Tests: `tests/telegramConversation.test.mjs`, and on a disposable database
`tests/telegramPermissions.sql` and `tests/complaintPhotoPermissions.sql`.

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

Residents can choose **Create account** on the sign-in page. Enable email
signups in Supabase Auth and allow the site's `/login` redirect URL for
confirmation emails. The signup trigger creates the resident profile and
notification preferences. If confirmation is enabled, open the email link in
the same browser or sign in after confirming. Otherwise the new session starts
immediately. Residents land on `/` by default.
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
`.env.local`. For a fresh database, apply the SQL files in
[supabase/migrations](supabase/migrations) in filename order, starting with
[the base schema](supabase/migrations/20261212000000_mutiara_connect_schema.sql).
For an existing database that already has the base schema, skip the first file.
If using Supabase migration tracking, confirm the schema matches and mark
`20261212000000` as applied before pushing any pending migrations. Use
[the complaint checks](tests/complaintPermissions.sql) and
[the publication checks](tests/publicationPermissions.sql) on a disposable database.

To preserve the public links for the five sourced notices, generate the
one-time import with `node supabase/scripts/import-construction-notices.mjs <staff-email>`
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

Complaint assignment does not send notifications.

### Construction entries: validation and notifications

Staff saves go through `/api/construction` instead of writing to Supabase from
the browser. The route checks that the request comes from this site, that the
caller is signed-in staff, and every field
([lib/constructionValidation.ts](lib/constructionValidation.ts)): allowed work
types, statuses and impact levels, real dates in order, text length limits, and
map points inside Penang. Fields such as the staff ID, slug and archive date are
set by the server and never taken from the browser. The write then uses the staff
member's own session, so row-level security and the database check still apply.

When an entry is first published, the database trigger in
`supabase/migrations/20261228010000_notify_construction_published.sql` creates
a notification that links to the entry and expires after its end date. Every
active resident whose preferences allow web updates (or urgent alerts, for
urgent entries) receives it. Guests see it in the public feed. Editing a
published entry or publishing it again does not send another notification,
and entries that have already ended send none. Telegram delivery is not built.

Run `npm run test:notifications` to test construction alerts and staff announcements
in an in-memory PostgreSQL database (PGlite). The tests use simulated Supabase
Auth users and the project's SQL triggers and policies. They need no credentials
and never contact the deployed database. Run
`node --experimental-strip-types --test tests/constructionValidation.test.mjs`
for construction input validation.

## Current status

Notification delivery through Telegram is not built yet.
