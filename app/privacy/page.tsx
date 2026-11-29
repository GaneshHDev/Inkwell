import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site/Chrome";
import { CONTACT_EMAIL } from "@/lib/site";
import "../site.css";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Inkwell stores, how locked entries are encrypted, and how to delete your data.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "November 29, 2026";

export default function Privacy() {
  return (
    <div className="site">
      <SiteHeader />
      <main className="wrap legal">
        <p className="eyebrow">Last updated {UPDATED}</p>
        <h1>Privacy policy</h1>
        <p className="lede">
          Inkwell is a journal, so we treat what you write as private by default. This page explains, in plain words,
          what we store and what we never see.
        </p>

        <h2>What we store</h2>
        <ul>
          <li>
            <strong>Your account.</strong> Your email address and a securely hashed password. If you sign in with
            Google, we receive your name, email address and profile picture from Google.
          </li>
          <li>
            <strong>Your journal.</strong> Your entries, folders, moods, settings and writing history (which days you
            wrote and how many words), so they can sync between your devices.
          </li>
          <li>
            <strong>Locked entries.</strong> Only their encrypted form. See below.
          </li>
        </ul>

        <h2>Locked entries are end-to-end encrypted</h2>
        <p>
          When you lock an entry, your browser encrypts it with AES-GCM using a 256-bit key derived from your passphrase
          (PBKDF2-SHA-256, 600,000 rounds). This happens on your device before the entry is saved or synced. Your
          passphrase and the key are never stored or sent to us, so we cannot read locked entries.
        </p>
        <p>
          A locked entry’s date, folder, mood and word count are not encrypted, because the app needs them to sort your
          entries and draw your writing streak. If you forget your passphrase, we cannot recover your locked entries.
        </p>

        <h2>Who can see your data</h2>
        <p>
          Your data is stored with our database provider, Supabase, and the site is hosted by Vercel. Database rules
          (row-level security) ensure that a signed-in account can only read and change its own data. We don’t read your
          entries, we don’t show ads, and we don’t sell or share your data with anyone.
        </p>

        <h2>Cookies and tracking</h2>
        <p>
          Inkwell uses your browser’s local storage to keep you signed in and to keep a copy of your journal on your
          device so it works offline. We don’t use advertising or tracking cookies.
        </p>

        <h2>Deleting your data</h2>
        <p>
          You can delete any entry at any time. To delete your whole account and everything in it, open the account menu
          at the bottom of the sidebar in the app and choose <strong>Delete account</strong>. This permanently removes
          your entries, folders, settings and login from our database. Signing out also removes the copy stored on that
          device.
        </p>

        <h2>Changes</h2>
        <p>If we change this policy, we’ll update the date at the top of this page.</p>

        {CONTACT_EMAIL && (
          <>
            <h2>Contact</h2>
            <p>
              Questions about your privacy? Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
