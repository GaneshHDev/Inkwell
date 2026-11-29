"use client";

import { useEffect, useRef, useState } from "react";
import { useVault } from "@/lib/vault";
import { IconLock } from "./Icons";
import { Modal } from "./Overlays";

const MIN_LEN = 4;

/** First-time setup: choose the passphrase that encrypts locked entries. */
export function CreatePassphraseModal({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const vault = useVault();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (a.length < MIN_LEN) return setErr(`Use at least ${MIN_LEN} characters.`);
    if (a !== b) return setErr("The two passphrases don't match.");
    if (!ack) return setErr("Please confirm you understand it can't be recovered.");
    setBusy(true);
    try {
      await vault.create(a);
      onDone();
    } catch {
      setErr("Something went wrong setting up encryption. Please try again.");
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Set a passphrase for locked entries"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="create-pass" className="btn" disabled={busy}>
            {busy ? "Encrypting…" : "Lock entry"}
          </button>
        </>
      }
    >
      <form id="create-pass" className="pass-form" onSubmit={submit}>
        <p>
          Locked entries are encrypted on this device before they’re saved or synced. One passphrase unlocks all of
          them. A short PIN works, but a longer phrase is much safer.
        </p>
        <input
          id="pass-new"
          type="password"
          className="field"
          placeholder="Passphrase or PIN"
          autoComplete="new-password"
          value={a}
          onChange={(e) => {
            setA(e.target.value);
            setErr("");
          }}
          autoFocus
        />
        <input
          id="pass-confirm"
          type="password"
          className="field"
          placeholder="Type it again"
          autoComplete="new-password"
          value={b}
          onChange={(e) => {
            setB(e.target.value);
            setErr("");
          }}
        />
        <div className="warning">
          <strong>If you forget this passphrase, your locked entries are gone for good.</strong> It is never stored or
          sent anywhere, so nobody, including us, can reset it or read your entries. Write it down somewhere safe.
        </div>
        <label className="check-row">
          <input id="pass-ack" type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          <span>I understand a forgotten passphrase can’t be recovered.</span>
        </label>
        {err && <div className="form-error">{err}</div>}
      </form>
    </Modal>
  );
}

/** Passphrase prompt in a dialog, used when locking an entry while the vault is closed. */
export function UnlockModal({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  return (
    <Modal title="Enter your passphrase" onClose={onClose} actions={null}>
      <UnlockForm onDone={onDone} compact />
    </Modal>
  );
}

/** Full-pane lock screen shown in place of a locked entry. */
export function LockScreen({ onUnlocked }: { onUnlocked?: () => void }) {
  return (
    <div className="lockscreen">
      <div className="lockscreen-inner">
        <div className="lock-badge">
          <IconLock size={22} />
        </div>
        <h2>This entry is locked</h2>
        <p>Enter your passphrase to read and edit your locked entries.</p>
        <UnlockForm onDone={onUnlocked} />
      </div>
    </div>
  );
}

function UnlockForm({ onDone, compact }: { onDone?: () => void; compact?: boolean }) {
  const vault = useVault();
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [shake, setShake] = useState(0);
  const [forgot, setForgot] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => ref.current?.focus(), []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pass) return;
    setBusy(true);
    try {
      await vault.unlock(pass);
      onDone?.();
    } catch {
      setErr("That passphrase isn’t right.");
      setShake((s) => s + 1);
      setBusy(false);
      ref.current?.select();
    }
  };

  return (
    <>
      <form className={`unlock-form${compact ? " compact" : ""}`} onSubmit={submit}>
        <input
          key={shake}
          ref={ref}
          id="unlock-pass"
          type="password"
          className={`field${shake ? " shake" : ""}`}
          placeholder="Passphrase"
          autoComplete="current-password"
          value={pass}
          onChange={(e) => {
            setPass(e.target.value);
            setErr("");
          }}
        />
        <button className="btn" disabled={busy || !pass}>
          {busy ? "Unlocking…" : "Unlock"}
        </button>
      </form>
      {err && <div className="form-error">{err}</div>}
      <button type="button" className="link-btn" onClick={() => setForgot(true)}>
        Forgot your passphrase?
      </button>
      {forgot && <ForgotModal onClose={() => setForgot(false)} />}
    </>
  );
}

function ForgotModal({ onClose }: { onClose: () => void }) {
  const vault = useVault();
  const [confirm, setConfirm] = useState("");
  return (
    <Modal
      title="Your passphrase can’t be recovered"
      onClose={onClose}
      actions={
        <>
          <button className="btn ghost" onClick={onClose}>
            Keep trying
          </button>
          <button
            className="btn danger"
            disabled={confirm !== "DELETE"}
            onClick={() => {
              vault.resetVault();
              onClose();
            }}
          >
            Delete locked entries
          </button>
        </>
      }
    >
      <p>
        Locked entries are encrypted with your passphrase, and it was never saved anywhere. Without it, nobody can open
        them.
      </p>
      <p>
        If you’re sure it’s lost, you can permanently delete every locked entry and set a new passphrase next time you
        lock something. Type <strong>DELETE</strong> to confirm.
      </p>
      <input
        id="forgot-confirm"
        className="field"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        placeholder="DELETE"
        autoComplete="off"
      />
    </Modal>
  );
}
