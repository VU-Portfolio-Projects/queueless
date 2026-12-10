import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { SHARED_CLINIC_SLUG } from "@/server/seed";

const screens = [
  {
    title: "Front desk",
    body: "Issue a token in two taps. Name and phone are optional. N starts a token, Space calls the next patient.",
    href: `/signin?clinic=${SHARED_CLINIC_SLUG}&role=desk`,
    link: "Open the desk",
  },
  {
    title: "Doctor",
    body: "Call next, skip someone who stepped out, mark a no-show, take a break. The backlog is always in view.",
    href: `/signin?clinic=${SHARED_CLINIC_SLUG}&role=doctor`,
    link: "Open the doctor console",
  },
  {
    title: "Waiting-room TV",
    body: "Numerals big enough to read from the back row, with a chime and a Telugu call-out for each token.",
    href: `/c/${SHARED_CLINIC_SLUG}/display`,
    link: "Open the TV display",
  },
  {
    title: "Patient's phone",
    body: "Scan the QR on the slip. No app and no login: people ahead, a wait range, and a buzz when you're next.",
    href: "/demo",
    link: "See it in the demo",
    plain: true,
  },
];

const steps = [
  "Open the demo: desk, TV and a patient's phone side by side.",
  "Press Issue token. A slip appears and the TV queue grows.",
  "Scan the slip's QR with your phone. The live page opens with no login.",
  "Press Call next. The TV rolls and the phone updates within a beat.",
  "Turn off the phone's Wi-Fi. It says it is reconnecting, then recovers.",
];

function HeroArt() {
  return (
    <div className="relative mx-auto w-full max-w-md pb-6 pt-2" aria-hidden>
      <div className="tv rounded-2xl bg-tv p-5 pb-44 text-tv-ink sm:pb-24 shadow-[var(--shadow)]">
        <div className="flex items-baseline justify-between text-sm font-bold text-tv-mute">
          <span>Sri Sai Clinic</span>
          <span>Room 1</span>
        </div>
        <p className="mt-3 text-sm font-semibold text-tv-mute">
          <span className="te">ఇప్పుడు</span> Now serving
        </p>
        <p className="num text-[7.5rem] text-led">23</p>
        <p className="text-sm font-semibold text-tv-mute">Up next</p>
        <p className="num flex gap-5 text-3xl">
          <span>24</span>
          <span>25</span>
          <span>26</span>
          <span className="text-led">27</span>
        </p>
      </div>
      <div className="slip-shadow absolute -bottom-2 right-3 w-[13.5rem] rotate-3 sm:-right-4">
        <div className="slip">
          <p className="muted text-xs font-semibold">Your token at Sri Sai Clinic</p>
          <p className="num text-7xl text-[#d4372b]">27</p>
          <div className="slip-tear" />
          <p className="te text-sm font-bold">మీ ముందు 3 మంది ఉన్నారు</p>
          <p className="muted text-sm">3 people ahead, about 15 to 30 min</p>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-20">
      <header className="flex items-center justify-between gap-4 py-4">
        <Wordmark />
        <Link href={`/signin?clinic=${SHARED_CLINIC_SLUG}`} className="text-sm font-bold underline underline-offset-4">
          Staff sign-in
        </Link>
      </header>

      <main id="main">
        <section className="grid items-center gap-x-12 gap-y-10 pb-16 pt-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:pt-16">
          <div>
            <h1 className="text-[clamp(2.4rem,6vw,4.25rem)]">
              The token line, on everyone&apos;s screen at once.
            </h1>
            <p className="mt-5 max-w-[34rem] text-lg text-mute">
              QueueLess runs the walk-in queue at a small clinic. The desk issues a token, the
              waiting-room TV calls it out, and each patient follows their place in line on their
              own phone. So they can wait at the tea stall instead of the corridor.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              {/* A plain link on purpose: /demo creates a private clinic, so it must not be prefetched. */}
              <a href="/demo" className="btn btn-red btn-big" data-testid="try-demo">
                Try the demo
              </a>
              <span className="text-sm text-mute">No sign-up. You get your own sample clinic.</span>
            </div>
          </div>
          <HeroArt />
        </section>

        <section aria-labelledby="screens-title" className="border-t border-line py-12">
          <h2 id="screens-title" className="text-2xl">
            Four screens, one queue
          </h2>
          <ul className="mt-6 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {screens.map((s) => (
              <li key={s.title} className="flex flex-col gap-2">
                <h3 className="text-lg">{s.title}</h3>
                <p className="text-mute">{s.body}</p>
                {s.plain ? (
                  <a href={s.href} className="mt-auto font-bold underline underline-offset-4">
                    {s.link}
                  </a>
                ) : (
                  <Link href={s.href} className="mt-auto font-bold underline underline-offset-4">
                    {s.link}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="steps-title" className="rounded-3xl bg-red-wash px-5 py-10 sm:px-10">
          <h2 id="steps-title" className="text-2xl">
            The 60-second tour
          </h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-5">
            {steps.map((step, i) => (
              <li key={step} className="flex gap-3 md:flex-col md:gap-2">
                <span className="num text-4xl text-red-text">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="mt-12 text-sm text-mute">
        <p>
          Every clinic, doctor and patient name here is sample data. Screens stay in step by
          checking the server about every two seconds.
        </p>
      </footer>
    </div>
  );
}
