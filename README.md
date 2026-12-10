# QueueLess

A live token queue for walk-in clinics: the receptionist issues a token in two taps, the waiting-room TV calls it out, and each patient follows their place in line on their own phone, with no app and no login.

**Live demo:** https://queueless-clinic.vercel.app

Press **Try the demo**. There is nothing to sign up for: you get a private sample clinic ("Sri Sai Clinic", two doctors, a morning's worth of tokens) that only you can change. To see the staff screens on their own, use **Staff sign-in** and pick a role; there are no passwords. Every clinic, doctor and patient name is sample data.

## 60-second demo

1. Open [/demo](https://queueless-clinic.vercel.app/demo) on a laptop: front desk, waiting-room TV and a patient's phone, side by side.
2. Press **Issue token**. A slip with a QR code appears and the TV's "up next" row grows.
3. Scan the slip's QR with a phone. The patient's live page opens, no login.
4. Press **Call next**. The TV number rolls and the phone updates within a beat.
5. Turn off Wi-Fi on the phone. It says "Last updated 12s ago, reconnecting", then recovers when the network returns.

## The problem

Most small clinics in Nellore run walk-in OP on paper tokens. Patients sit in a crowded room for hours with no idea when their number will come, the receptionist answers "how long?" all day, and the doctor cannot see the backlog. Booking apps solve appointments, not the walk-in line, and they want installs and fees.

QueueLess asks nothing of the patient. Scan the QR on the slip and a page shows your number, how many people are ahead and a wait range. Go and have tea; come back when it says you're next.

## Key decisions and why

**Polling, not websockets.** Screens stay in step by polling. Each one asks a small JSON endpoint "anything newer than version 41?" about every 2 seconds while its tab is visible. Every write bumps a version number on the clinic row inside its transaction, so the usual answer is a few bytes (`{"version":41,"unchanged":true}`) from one indexed read. When the version moves, the screen downloads the queue again. This app runs on Vercel Functions with a Neon Postgres database, which has no push channel of its own, and a clinic queue changes a few times a minute. Two seconds is inside "a beat" for a waiting room, it survives flaky mobile data without reconnect logic, and it needs no extra service. The cost is honest: up to 2 seconds of lag on other devices, and steady request volume while tabs are open.

**Instant inside one browser.** The screen that pressed the button does not wait for a poll: the Server Action returns the fresh queue and it is drawn at once (and before that, `useOptimistic` draws the expected result). Other tabs in the same browser get a `BroadcastChannel` ping and refetch immediately. That is why `/demo` feels immediate. Other devices catch up on their next poll.

**Token numbers come from a locked row.** Issuing a token runs in a transaction that takes `SELECT ... FOR UPDATE` on the session row, reads `next_number`, inserts the token and increments. Two desks pressing Issue at the same moment queue up behind the lock and get consecutive numbers. A unique index on `(session_id, number)` backs it up.

**A double tap makes one token.** The desk generates an idempotency key per intended token and sends it with the request. The key is only replaced after the server confirms, so a double tap or a retry after a timeout carries the same key and the server returns the token it already made (`(session_id, idempotency_key)` is unique).

**One view model, three projections.** The server builds one staff view of the clinic. Pure functions in `src/lib/queue-view.ts` project it down to the TV view (numbers only) and the patient view (your token plus counts). The server uses them to build the public JSON; `/demo` uses the same functions in the browser to drive its TV and phone panes. So the public screens can never show more than the projection contains, and the rules are unit tested once.

**Patients are never exposed to each other.** The patient page is reached by an unguessable id (128 random bits), not the token number. Its feed carries that patient's own token and counts. The TV feed carries numbers only. Names and phones exist only in the staff feed, which requires the signed cookie. The share image for a token link shows the number and clinic, never a name.

**No accounts.** A founder checking a portfolio link should not meet a signup form. Sign-in is one click that sets a signed (HMAC-SHA256), http-only cookie holding a role per clinic. `proxy.ts` turns away requests for staff pages without the role, and every Server Action and the staff feed check the cookie again, since a proxy alone is not authorisation.

**Each demo visitor gets their own clinic.** `/demo` creates a seeded clinic per visitor, so two people trying it at once do not fight over one queue. A Vercel schedule runs a private function at 02:00 India time every night that deletes demo clinics older than a day and restores the shared sample clinic.

**Waits are ranges.** The estimate is people ahead multiplied by the rolling average of the last 10 consults, widened into a range and snapped to 5 minutes ("about 20 to 45 min"). An exact minute would be a lie. During a doctor's break the estimate is replaced by "wait time paused".

**English by default, Telugu available.** Every screen is in English. The patient page and the TV have a small "English / తెలుగు" switch; choosing Telugu shows the Telugu strings instead (one language at a time) and the device remembers it (`localStorage`). The TV's spoken call-out (Web Speech API) follows the same switch: English by default, Telugu when the TV is set to Telugu and the device has a Telugu voice. A chime generated with WebAudio always plays (no audio files), so a device without the right voice still announces each call. Both languages live in `src/i18n/en.ts` and `src/i18n/te.ts`, with the same keys, checked by the type system and a unit test.

## Architecture

| Route | What it is |
|---|---|
| `/` | Landing page with the demo button |
| `/demo` | Desk, TV and patient phone side by side, on a private seeded clinic |
| `/c/[clinic]/desk` | Front desk. Staff only. Issue, call next, skip, no-show, put back in line, close the day |
| `/c/[clinic]/doctor` | Doctor console. Staff only. Call next, patient is in, skip, no-show, take a break |
| `/c/[clinic]/display` | Public waiting-room TV. Full screen, wake lock, chime and spoken call-out (English or Telugu) |
| `/t/[tokenId]` | Public patient page by unguessable id, with a share image (`opengraph-image.tsx`) |
| `/api/qr/[tokenId]` | PNG QR code for the slip |
| `/api/clinics/[clinic]/state` | Polling feed: TV view, or staff view with the cookie |
| `/api/tokens/[tokenId]` | Polling feed for one patient |
| `/signin` | One-click role sign-in |

```
 desk / doctor                      TV                    patient phone
      |                              |                          |
      | Server Action                | GET state?v=41           | GET tokens/[id]?v=41
      v                              v                          v
 +------------------------------------------------------------------------+
 |  Next.js on Vercel                                                     |
 |  Zod -> role check -> transaction:                                     |
 |    lock session row -> change tokens -> clinics.version + 1            |
 |  feeds: version unchanged -> {"unchanged":true}                        |
 |         version moved     -> staff view -> TV / patient projection     |
 +------------------------------------------------------------------------+
                                   |
                     Neon Postgres (Drizzle, node-postgres)
          clinics -< doctors -< sessions -< tokens
```

Data model (`db/schema.ts`):

```
clinics   (id, name, slug, timezone, version, is_demo)
doctors   (id, clinic_id, name, room, sort)
sessions  (id, doctor_id, date, seq, status: open|break|closed, next_number, break_started_at, closed_at)
tokens    (id, session_id, number, public_id, status: waiting|called|in_consult|done|skipped|no_show,
           patient_name?, phone?, idempotency_key, issued_at, called_at, done_at,
           back_requested_at, requeued_at, queue_pos)
```

A session is one doctor's queue for one day in the clinic's timezone. The first read after midnight closes yesterday's session and opens a new one numbered from 1. Closing the day and starting again also makes a new session.

Stack: Next.js 16 (App Router, Cache Components, Server Actions, `proxy.ts`), React 19, TypeScript strict, Tailwind 4, Zod, Drizzle with `pg` on Neon Postgres, hosted on Vercel (Fluid Compute, a Vercel schedule for the nightly reset), Vitest, Playwright.

## UX details worth noticing

- The TV number rolls only when it changes, and only on the TV, so the change is noticed from across the room. Reduced-motion settings turn it off.
- When polling fails the screen says "Last updated 40s ago, reconnecting" instead of showing stale numbers as if they were live.
- "You're next" vibrates the phone and plays a chime if the patient turned sound on.
- A skipped patient gets one clear button, "Tell the desk you're back". The desk sees "Says they're back" on that token and chooses where they go: the front of the line, after the next 3 waiting (or the end if fewer are waiting), or the end. Each choice sets a place-in-line value (`tokens.queue_pos`) between or beyond the neighbours, and the server, the optimistic desk and the patient's "people ahead" all sort by it the same way.
- Desk keys: `N` starts a new token, `Space` calls the next patient. Everything is reachable by keyboard with a visible focus ring.
- A doctor's break shows on the TV and pauses the estimate on phones.
- Closing the day shows a summary: issued, seen, no-shows, average and longest wait, average consult.
- The slip prints on its own (`Print slip`), sized for a receipt printer.
- Light and dark themes are both designed. The slip stays paper-white in the dark; the TV is always black.
- Works at 360px wide with no sideways scroll. The TV numerals scale with the panel using container units.

## What I'd build next

- An owner chart of average wait by hour across the week.
- Sharing the token link over WhatsApp from the desk.
- A kiosk mode where patients take their own token.
- Server-sent events for the TV where the host supports long-lived responses, keeping polling as the fallback.
- A proper clinic setup screen (doctors, rooms, opening hours) and real staff accounts.

## Run locally

Needs Node 20 or newer, pnpm and Docker (for a local Postgres).

```bash
pnpm install
docker run -d --name queueless-pg -e POSTGRES_PASSWORD=local -e POSTGRES_DB=queueless -p 127.0.0.1:5441:5432 postgres:17
cp .env.example .env.development.local   # set SESSION_SECRET to any random 32+ characters
cp .env.development.local .env.production.local
node --env-file=.env.development.local node_modules/drizzle-kit/bin.cjs migrate   # creates the tables
pnpm dev                                  # http://localhost:3000
```

The sample clinic seeds itself on first visit. Migrations are plain SQL in `drizzle/`; `pnpm db:migrate` applies them to whatever `DATABASE_URL` is set in the shell.

```bash
pnpm check        # lint, typecheck, unit tests, production build, Playwright against next start
pnpm test:live    # the same Playwright tests against the deployed site
```

`tests/concurrency.db.test.ts` runs against the real Postgres: twenty token issues at the same instant on one session must come back as twenty consecutive numbers, and five requests with the same idempotency key must make one token. Without the `FOR UPDATE` on the session row it fails with a duplicate-number error.

## Deploy (Vercel)

The Vercel project gets `DATABASE_URL` from the Neon integration. `SESSION_SECRET` is set once per environment with `vercel env add SESSION_SECRET production` (and `preview`, `development`). Pushing to GitHub does not deploy.

```bash
vercel env pull .env.local --yes
node --env-file=.env.local node_modules/drizzle-kit/bin.cjs migrate   # production migrations, from the laptop
vercel deploy --prod
```

The nightly reset is a static schedule in `vercel.json` (`nightly-reset`, `0 2 * * *` in `Asia/Kolkata`) that targets the private function `src/app/api/nightly-reset/route.ts`. On the Hobby plan it fires within 15 minutes after 02:00. The reset takes an advisory lock and can run any number of times.
