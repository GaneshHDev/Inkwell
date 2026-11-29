"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createVault, decryptText, encryptText, openVault } from "./crypto";
import { useStore } from "./store";
import { deriveMeta } from "./utils";

/** Lock again after the tab has been in the background this long. */
const AUTO_LOCK_MS = 5 * 60 * 1000;

interface Plain {
  /** IV of the ciphertext this plaintext came from, to notice remote changes. */
  iv: string;
  html: string;
}

function useVaultInternal() {
  const store = useStore();
  const { data } = store;
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [plain, setPlain] = useState<Record<string, Plain>>({});
  const chains = useRef<Record<string, Promise<unknown>>>({});

  const lockNow = useCallback(() => {
    setKey(null);
    setPlain({});
  }, []);

  // Decrypt locked notes whenever the vault is open and a note's ciphertext is new to us
  // (first unlock, or an edit arriving from another device).
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const todo = data.notes.filter((n) => n.locked && n.cipher && plain[n.id]?.iv !== n.cipher.iv);
    if (!todo.length) return;
    (async () => {
      const out: Record<string, Plain> = {};
      for (const n of todo) {
        try {
          out[n.id] = { iv: n.cipher!.iv, html: await decryptText(key, n.cipher!) };
        } catch {
          out[n.id] = { iv: n.cipher!.iv, html: "<div>This entry could not be decrypted.</div>" };
        }
      }
      if (!cancelled) setPlain((p) => ({ ...p, ...out }));
    })();
    return () => {
      cancelled = true;
    };
  }, [key, data.notes, plain]);

  // Auto-lock when the tab stays hidden.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const onVis = () => {
      if (t) clearTimeout(t);
      if (document.hidden && key) t = setTimeout(lockNow, AUTO_LOCK_MS);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (t) clearTimeout(t);
    };
  }, [key, lockNow]);

  const create = useCallback(
    async (passphrase: string) => {
      const { vault, key } = await createVault(passphrase);
      store.setVault(vault);
      setKey(key);
    },
    [store],
  );

  const unlock = useCallback(
    async (passphrase: string) => {
      if (!data.vault) throw new Error("no-vault");
      setKey(await openVault(passphrase, data.vault));
    },
    [data.vault],
  );

  /** Run encryption jobs for one note strictly in order, so a slow save can't overwrite a newer one. */
  const queue = useCallback((id: string, job: () => Promise<void>) => {
    const next = (chains.current[id] || Promise.resolve()).then(job, job);
    chains.current[id] = next.catch(() => {});
    return next;
  }, []);

  const lockNote = useCallback(
    (id: string, html: string) =>
      queue(id, async () => {
        if (!key) throw new Error("vault-locked");
        const cipher = await encryptText(key, html);
        setPlain((p) => ({ ...p, [id]: { iv: cipher.iv, html } }));
        store.lockNote(id, cipher);
      }),
    [key, store, queue],
  );

  const saveLocked = useCallback(
    (id: string, html: string) =>
      queue(id, async () => {
        if (!key) return;
        const cipher = await encryptText(key, html);
        setPlain((p) => ({ ...p, [id]: { iv: cipher.iv, html } }));
        store.updateLocked(id, cipher, deriveMeta(html).wordCount);
      }),
    [key, store, queue],
  );

  const removeLock = useCallback(
    (id: string) =>
      queue(id, async () => {
        const p = plain[id];
        if (!key || !p) throw new Error("vault-locked");
        store.unlockNote(id, p.html);
      }),
    [key, plain, store, queue],
  );

  /** Forgotten passphrase: the only way forward is to delete locked entries and start over. */
  const resetVault = useCallback(() => {
    for (const n of data.notes) if (n.locked) store.deleteNote(n.id);
    store.setVault(null);
    lockNow();
  }, [data.notes, store, lockNow]);

  return useMemo(
    () => ({
      hasVault: !!data.vault,
      unlocked: !!key,
      plain,
      create,
      unlock,
      lockNow,
      lockNote,
      saveLocked,
      removeLock,
      resetVault,
    }),
    [data.vault, key, plain, create, unlock, lockNow, lockNote, saveLocked, removeLock, resetVault],
  );
}

export type VaultApi = ReturnType<typeof useVaultInternal>;
const VaultContext = createContext<VaultApi | null>(null);

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const v = useVaultInternal();
  return <VaultContext.Provider value={v}>{children}</VaultContext.Provider>;
}

export function useVault() {
  const v = useContext(VaultContext);
  if (!v) throw new Error("useVault must be used inside VaultProvider");
  return v;
}

/** Title and preview to show for a note, decrypting locked ones when the vault is open. */
export function displayOf(n: { locked: boolean; title: string; preview: string; id: string }, plain: Record<string, Plain>) {
  if (!n.locked) return { title: n.title, preview: n.preview, sealed: false };
  const p = plain[n.id];
  if (!p) return { title: "Locked entry", preview: "Enter your passphrase to read", sealed: true };
  const m = deriveMeta(p.html);
  return { title: m.title, preview: m.preview, sealed: false };
}
