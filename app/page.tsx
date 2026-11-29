import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { AuthForward } from "@/components/site/AuthForward";
import { SiteFooter, SiteHeader } from "@/components/site/Chrome";
import { SITE_DESCRIPTION } from "@/lib/site";
import "./site.css";

export const metadata: Metadata = {
  title: { absolute: "Inkwell: a private journal with a writing streak" },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

const EXTRAS: { title: string; body: string }[] = [
  { title: "Moods", body: "Tag each entry with how it felt, then filter by mood or see your year at a glance." },
  { title: "Folders", body: "Nest them as deep as you like. Drag entries and folders wherever they belong." },
  { title: "Hidden entries", body: "Keep an entry out of your everyday list without locking it." },
  { title: "Instant search", body: "Finds any word you’ve written, including locked entries while they’re open." },
  { title: "Every device", body: "Sign in on your phone and laptop. Changes appear on both, live." },
  { title: "Works offline", body: "Keep writing on a plane. Everything syncs when you’re back online." },
  { title: "Export", body: "Download any entry as Markdown or save it as a PDF. Your words stay yours." },
  { title: "Keyboard first", body: "New entry, search, lock and focus mode are all one shortcut away." },
];

const SPECS: [string, string][] = [
  ["Encryption", "AES-GCM with a 256-bit key"],
  ["Key", "Derived from your passphrase with PBKDF2-SHA-256, 600,000 rounds"],
  ["Where", "In your browser, before the entry is saved or synced"],
  ["Stored on our servers", "Ciphertext only. The database refuses readable text for a locked entry."],
  ["Your passphrase", "Never stored, never sent. Not even we can reset it."],
];

export default function Landing() {
  return (
    <div className="site">
      <AuthForward />
      <SiteHeader />

      <main>
        <section className="hero wrap">
          <p className="eyebrow">A journal for your days</p>
          <h1>A quiet place to write.</h1>
          <p className="lede">
            Inkwell is a calm, private journal. Write without clutter, watch your writing streak grow, and lock the
            entries that matter with encryption only you can open.
          </p>
          <div className="cta-row">
            <Link className="s-btn primary" href="/app?signup=1">
              Start writing, it’s free
            </Link>
            <a className="s-btn ghost" href="#privacy">
              How privacy works
            </a>
          </div>
          <p className="fine">Works in your browser on phone and desktop. Install it like an app.</p>
        </section>

        <div className="wrap shot-hero">
          <Image
            src="/screens/app.jpg"
            alt="Inkwell showing a journal entry called Sunday by the window, with folders on the left and a list of entries by date"
            width={2880}
            height={1800}
            priority
            sizes="(max-width: 1200px) 100vw, 1160px"
          />
        </div>

        <section id="features" className="wrap features">
          <article className="feature">
            <div className="f-copy">
              <h2>Writing that gets out of the way</h2>
              <p>
                Entries save as you type, so there is no save button. Focus mode dims everything except the paragraph
                you’re on. Each blank page offers a gentle prompt, and a small stamp records exactly when you wrote it.
              </p>
            </div>
            <Image
              src="/screens/focus-crop.jpg"
              alt="Focus mode: the paragraph being written is bright and the rest of the entry is dimmed"
              width={1766}
              height={1200}
              sizes="(max-width: 900px) 100vw, 640px"
            />
          </article>

          <article className="feature flip">
            <div className="f-copy">
              <h2>Watch the habit form</h2>
              <p>
                Every day you write fills a square, and the deeper the green, the more you wrote. Your current streak,
                your longest one, and how the year felt all sit on one page.
              </p>
            </div>
            <Image
              src="/screens/streak-crop.jpg"
              alt="Writing streak page with a full-year heatmap of green squares and streak totals"
              width={2404}
              height={1240}
              sizes="(max-width: 900px) 100vw, 640px"
            />
          </article>

          <article className="feature">
            <div className="f-copy">
              <h2>Some pages are just for you</h2>
              <p>
                Hide an entry from your everyday list, or lock it with a passphrase. Locked entries are encrypted on your
                device before they’re saved anywhere, and they lock again on their own when you step away.
              </p>
            </div>
            <Image
              src="/screens/locked.jpg"
              alt="A locked entry asking for a passphrase, with the entry list showing it as Locked entry"
              width={2880}
              height={1800}
              sizes="(max-width: 900px) 100vw, 640px"
            />
          </article>
        </section>

        <section id="privacy" className="privacy-band">
          <div className="wrap privacy-grid">
            <div>
              <p className="eyebrow">Privacy</p>
              <h2>Locked means locked.</h2>
              <p>
                When you lock an entry, it’s encrypted in your browser with a key made from your passphrase. Our servers
                only ever receive scrambled text they can’t read.
              </p>
              <p>
                Everything else in your journal is protected by row-level security, so your account can only ever reach
                its own data. No ads, no selling your data, no tracking.
              </p>
              <p className="warn">
                The trade-off is real: if you forget your passphrase, nobody can recover your locked entries. Inkwell
                tells you this clearly before you set one.
              </p>
            </div>
            <dl className="specs">
              {SPECS.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="wrap extras-wrap">
          <div className="extras-head">
            <h2>Small things, done well</h2>
            <p>Everything a daily journal needs, and nothing it doesn’t.</p>
          </div>
          <div className="extras-grid">
            <ul className="extras">
              {EXTRAS.map((x) => (
                <li key={x.title}>
                  <h3>{x.title}</h3>
                  <p>{x.body}</p>
                </li>
              ))}
            </ul>
            <div className="phone">
              <Image
                src="/screens/phone-entry.jpg"
                alt="Inkwell on a phone, showing a journal entry"
                width={780}
                height={1688}
                sizes="280px"
              />
            </div>
          </div>
        </section>

        <section className="wrap closing">
          <h2>Start tonight. A few lines is enough.</h2>
          <Link className="s-btn primary" href="/app?signup=1">
            Create your journal
          </Link>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
