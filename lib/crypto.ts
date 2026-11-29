/**
 * End-to-end encryption for locked notes, entirely in the browser (Web Crypto API).
 *
 * - Key: PBKDF2-SHA-256 (600,000 iterations) over the passphrase with a random 16-byte salt,
 *   producing a non-extractable AES-GCM 256-bit key. The key never leaves memory.
 * - Each note: AES-GCM with a fresh random 12-byte IV.
 * - The passphrase and key are never stored or sent anywhere. Only ciphertext, the salt,
 *   and an encrypted check value are saved (locally and in the cloud).
 */
import type { Cipher, Vault } from "./types";

export const PBKDF2_ITERATIONS = 600_000;
const CHECK_PLAINTEXT = "inkwell-vault-check-v1";

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase.normalize("NFC")), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptText(key: CryptoKey, text: string): Promise<Cipher> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(text)));
  return { v: 1, iv: toB64(iv), data: toB64(data) };
}

export async function decryptText(key: CryptoKey, c: Cipher): Promise<string> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(c.iv) }, key, fromB64(c.data));
  return dec.decode(plain);
}

export async function createVault(passphrase: string): Promise<{ vault: Vault; key: CryptoKey }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const check = await encryptText(key, CHECK_PLAINTEXT);
  return { vault: { salt: toB64(salt), iterations: PBKDF2_ITERATIONS, check }, key };
}

/** Derive the key and confirm it's right. Throws "wrong-passphrase" if it isn't. */
export async function openVault(passphrase: string, vault: Vault): Promise<CryptoKey> {
  const key = await deriveKey(passphrase, fromB64(vault.salt), vault.iterations);
  try {
    if ((await decryptText(key, vault.check)) === CHECK_PLAINTEXT) return key;
  } catch {
    /* AES-GCM auth failure means the key is wrong */
  }
  throw new Error("wrong-passphrase");
}
