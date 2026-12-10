# QueueLess

A live token queue for walk-in clinics: the receptionist issues a token in two taps, the waiting-room TV calls it out, and each patient follows their place in line on their own phone, with no app and no login.

**Live demo:** https://queueless-clinic.netlify.app

Press **Try the demo**. There is nothing to sign up for: you get a private sample clinic ("Sri Sai Clinic", two doctors, a morning's worth of tokens) that only you can change. To see the staff screens on their own, use **Staff sign-in** and pick a role; there are no passwords. Every clinic, doctor and patient name is sample data.

## 60-second demo

1. Open [/demo](https://queueless-clinic.netlify.app/demo) on a laptop: front desk, waiting-room TV and a patient's phone, side by side.
2. Press **Issue token**. A slip with a QR code appears and the TV's "up next" row grows.
3. Scan the slip's QR with a phone. The patient's live page opens, no login.
4. Press **Call next**. The TV number rolls and the phone updates within a beat.
5. Turn off Wi-Fi on the phone. It says "Last updated 12s ago, reconnecting", then recovers when the network returns.

## The problem

Most small clinics in Nellore run walk-in OP on paper tokens. Patients sit in a crowded room for hours with no idea when their number will come, the receptionist answers "how long?" all day, and the doctor cannot see the backlog. Booking apps solve appointments, not the walk-in line, and they want installs and fees.

QueueLess asks nothing of the patient. Scan the QR on the slip and a page shows your number, how many people are ahead and a wait range. Go and have tea; come back when it says you're next.

## Key decisions and why

**Polling, not websockets.** Screens stay in step by polling. Each one asks a small JSON endpoint "anything newer than version 41?" about every 2 seconds while its tab is visible. Every write bumps a version number on the clinic row inside its transaction, so the usual answer is a few bytes (`{"version":41,"unchanged":true}`) from one indexed read. When the version moves, the screen downloads the queue again. This app runs on Netlify functions with Netlify Database (Postgres), which has no push channel, and a clinic queue changes a few times a minute. Two seconds is inside "a beat" for a waiting room, it survives flaky mobile data without reconnect logic, and it needs no extra service. The cost is honest: up to 2 seconds of lag on other devices, and steady request volume while tabs are open.

**Instant inside one browser.** The screen that pressed the button does not wait for a poll: the Server Action returns the fresh queue and it is drawn at once (and before that, `useOptimistic` draws the expected result). Other tabs in the same browser get a `BroadcastChannel` ping and refetch immediately. That is why `/demo` feels immediate. Other devices catch up on their next poll.

**Token numbers come from a locked row.** Issuing a token runs in a transaction that takes `SELECT ... FOR UPDATE` on the session row, reads `next_number`, inserts the token and increments. Two desks pressing Issue at the same moment queue up behind the lock and get consecutive numbers. A unique index on `(session_id, number)` backs it up.

**A double tap makes one token.** The desk generates an idempotency key per intended token and sends it with the request. The key is only replaced after the server confirms, so a double tap or a retry after a timeout carries the same key and the server returns the token it already made (`(session_id, idempotency_key)` is unique).

**One view model, three projections.** The server builds one staff view of the clinic. Pure functions in `src/lib/queue-view.ts` project it down to the TV view (numbers only) and the patient view (your token plus counts). The server uses them to build the public JSON; `/demo` uses the same functions in the browser to drive its TV and phone panes. So the public screens can never show more than the projection contains, and the rules are unit tested once.

**Patients are never exposed to each other.** The patient page is reached by an unguessable id (128 random bits), not the token number. Its feed carries that patient's own token and counts. The TV feed carries numbers only. Names and phones exist only in the staff feed, which requires the signed cookie. The share image for a token link shows the number and clinic, never a name.

**No accounts.** A founder checking a portfolio link should not meet a signup form. Sign-in is one click that sets a signed (HMAC-SHA256), http-only cookie holding a role per clinic. `proxy.ts` turns away requests for staff pages without the role, and every Server Action and the staff feed check the cookie again, since a proxy alone is not authorisation.

**Each demo visitor gets their own clinic.** `/demo` creates a seeded clinic per visitor, so two people trying it at once do not fight over one queue. A scheduled function deletes demo clinics after a day and restores the shared sample clinic every night.

**Waits are ranges.** The estimate is people ahead multiplied by the rolling average of the last 10 consults, widened into a range and snapped to 5 minutes ("about 20 to 45 min"). An exact minute would be a lie. During a doctor's break the estimate is replaced by "wait time paused".

**Telugu where patients read.** The patient page and the TV are in Telugu with English beside it. The TV speaks the call-out in Telugu through the Web Speech API when the device has a Telugu voice, and always plays a chime generated with WebAudio (no audio files). All Telugu strings are in `src/i18n/te.ts` so they can be reviewed in one place.

## Architecture

| Route | What it is |
|---|---|
| `/` | Landing page with the demo button |
| `/demo` | Desk, TV and patient phone side by side, on a private seeded clinic |
| `/c/[clinic]/desk` | Front desk. Staff only. Issue, call next, skip, no-show, put back in line, close the day |
| `/c/[clinic]/doctor` | Doctor console. Staff only. Call next, patient is in, skip, no-show, take a break |
| `/c/[clinic]/display` | Public waiting-room TV. Full screen, wake lock, chime and Telugu call-out |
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
 |  Next.js on Netlify                                                    |
 |  Zod -> role check -> transaction:                                     |
 |    lock session row -> change tokens -> clinics.version + 1            |
 |  feeds: version unchanged -> {"unchanged":true}                        |
 |         version moved     -> staff view -> TV / patient projection     |
 +------------------------------------------------------------------------+
                                   |
                     Netlify Database (Postgres, Drizzle)
          clinics -< doctors -< sessions -< tokens
```

Data model (`db/schema.ts`):

```
clinics   (id, name, slug, timezone, version, is_demo)
doctors   (id, clinic_id, name, room, sort)
sessions  (id, doctor_id, date, seq, status: open|break|closed, next_number, break_started_at, closed_at)
tokens    (id, session_id, number, public_id, status: waiting|called|in_consult|done|skipped|no_show,
           patient_name?, phone?, idempotency_key, issued_at, called_at, done_at,
           back_requested_at, requeued_at)
```

A session is one doctor's queue for one day in the clinic's timezone. The first read after midnight closes yesterday's session and opens a new one numbered from 1. Closing the day and starting again also makes a new session.

Stack: Next.js 16 (App Router, Cache Components, Server Actions, `proxy.ts`), React 19, TypeScript strict, Tailwind 4, Zod, Drizzle on Netlify Database, Vitest, Playwright.

## UX details worth noticing

- The TV number rolls only when it changes, and only on the TV, so the change is noticed from across the room. Reduced-motion settings turn it off.
- When polling fails the screen says "Last updated 40s ago, reconnecting" instead of showing stale numbers as if they were live.
- "You're next" vibrates the phone and plays a chime if the patient turned sound on.
- A skipped patient gets one clear button, "Tell the desk you're back". The desk sees "Says they're back" on that token and puts them at the front of the line.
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

Needs Node 20 or newer, pnpm, and the Netlify CLI (`npm i -g netlify-cli`), which provides the local database.

```bash
pnpm install
cp .env.example .env.local        # then set SESSION_SECRET to any random 32+ characters
netlify database migrations apply # creates the tables in the local database
netlify dev                       # http://localhost:8888
```

The sample clinic seeds itself on first visit.

```bash
pnpm check        # lint, typecheck, unit tests, Playwright (starts netlify dev if it isn't running)
pnpm test:live    # the same Playwright tests against the deployed site
```

One thing to know about local development: the local Netlify database is PGlite, a single Postgres session shared by all connections, so row locks cannot be exercised there. `src/server/db.ts` runs local transactions one at a time to compensate. The concurrency test (`e2e/edge-cases.spec.ts`) only proves the row lock when run against the deployed site.

Deploy:

```bash
netlify env:set SESSION_SECRET <random> --secret   # once
netlify deploy --build --prod                      # applies pending migrations, then deploys
```

Two things that bite when deploying from Windows:

- Stop `netlify dev` first. The build renames `.next`, which fails while the dev server holds it open ("Failed publishing static content").
- `@netlify/plugin-nextjs` is pinned in devDependencies with a one-line patch (`patches/`). Without it the adapter cannot bundle `proxy.ts` on Windows: it registers modules under `/C:/...` and looks them up under `C:/...` ("Cannot find module ./webpack-runtime.js"). The patch is not needed on Linux or macOS.
