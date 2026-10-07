// End-to-end encryption helpers (browser only, WebCrypto).
// Each user has an ECDH P-256 key pair. The private key never leaves the device
// unencrypted: it is cached locally and backed up encrypted with a key derived
// from the user's password (PBKDF2), so the server can never read it.
// Each message gets a fresh AES-GCM key, wrapped separately for every recipient
// using an ECDH-derived pair key (sender <-> recipient).
import { supabase } from "@/integrations/supabase/client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();
const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;
const storeKey = (uid: string) => `onyx-e2e-v1-${uid}`;

export function b64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const rand = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));

async function aesEncrypt(key: CryptoKey, data: Uint8Array<ArrayBuffer>): Promise<string> {
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, key, data));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return b64(out);
}
async function aesDecrypt(key: CryptoKey, packed: string): Promise<Uint8Array<ArrayBuffer>> {
  const all = unb64(packed);
  return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, key, all.slice(12)));
}

async function passwordKey(password: string, salt: string) {
  const base = await subtle().importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", salt: unb64(salt), iterations: 310000, hash: "SHA-256" }, base,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export type Identity = { priv: CryptoKey; publicKey: string };
const cache = new Map<string, Identity>();

export async function loadIdentity(uid: string): Promise<Identity | null> {
  if (cache.has(uid)) return cache.get(uid)!;
  const raw = localStorage.getItem(storeKey(uid));
  if (!raw) return null;
  try {
    const { priv, pub } = JSON.parse(raw);
    // Make sure the server copy of our public key matches this device.
    const { data } = await db.rpc("get_my_key_backup");
    const server = data?.[0];
    if (server?.public_key && server.public_key !== pub) { localStorage.removeItem(storeKey(uid)); return null; }
    const id = { priv: await subtle().importKey("jwk", priv, ECDH, false, ["deriveKey"]), publicKey: pub as string };
    cache.set(uid, id);
    return id;
  } catch { return null; }
}

/** Restore the key pair from the encrypted backup, or create one on first use. */
export async function unlockWithPassword(uid: string, password: string): Promise<Identity> {
  const { data, error } = await db.rpc("get_my_key_backup");
  if (error) throw error;
  const row = data?.[0] as { public_key: string | null; key_backup: string | null; key_salt: string | null } | undefined;
  let privJwk: JsonWebKey; let pub: string;
  if (row?.key_backup && row.key_salt && row.public_key) {
    const k = await passwordKey(password, row.key_salt);
    try { privJwk = JSON.parse(dec.decode(await aesDecrypt(k, row.key_backup))); }
    catch { throw new Error("Wrong password — couldn't unlock your encrypted messages."); }
    pub = row.public_key;
  } else {
    const pair = await subtle().generateKey(ECDH, true, ["deriveKey"]);
    privJwk = await subtle().exportKey("jwk", pair.privateKey);
    pub = JSON.stringify(await subtle().exportKey("jwk", pair.publicKey));
    const salt = b64(rand(16));
    const backup = await aesEncrypt(await passwordKey(password, salt), enc.encode(JSON.stringify(privJwk)));
    const r = await db.rpc("set_my_keys", { _public_key: pub, _backup: backup, _salt: salt });
    if (r.error) throw r.error;
  }
  localStorage.setItem(storeKey(uid), JSON.stringify({ priv: privJwk, pub }));
  cache.delete(uid);
  const id = await loadIdentity(uid);
  if (!id) throw new Error("Could not store encryption key on this device");
  return id;
}

/** Re-encrypt the private key backup under a new password (call after a password change). */
export async function rewrapBackup(uid: string, newPassword: string) {
  const raw = localStorage.getItem(storeKey(uid));
  if (!raw) return;
  const { priv, pub } = JSON.parse(raw);
  const salt = b64(rand(16));
  const backup = await aesEncrypt(await passwordKey(newPassword, salt), enc.encode(JSON.stringify(priv)));
  await db.rpc("set_my_keys", { _public_key: pub, _backup: backup, _salt: salt });
}

export function forgetIdentity(uid: string) { localStorage.removeItem(storeKey(uid)); cache.delete(uid); }

const pairCache = new Map<string, Promise<CryptoKey>>();
function pairKey(me: Identity, otherPub: string) {
  const k = me.publicKey + "|" + otherPub;
  if (!pairCache.has(k)) {
    pairCache.set(k, (async () => {
      const pub = await subtle().importKey("jwk", JSON.parse(otherPub), ECDH, false, []);
      return subtle().deriveKey({ name: "ECDH", public: pub }, me.priv, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    })());
  }
  return pairCache.get(k)!;
}

export type Payload = { t?: string; m?: { url: string; key: string; mime: string; name: string } };

export async function encryptMessage(me: Identity, myId: string, payload: Payload, recipients: { id: string; public_key: string | null }[]) {
  const msgKeyRaw = rand(32);
  const msgKey = await subtle().importKey("raw", msgKeyRaw, "AES-GCM", false, ["encrypt"]);
  const content = await aesEncrypt(msgKey, enc.encode(JSON.stringify(payload)));
  const keys: Record<string, string> = {};
  const list = [...recipients.filter((r) => r.public_key && r.id !== myId), { id: myId, public_key: me.publicKey }];
  for (const r of list) keys[r.id] = await aesEncrypt(await pairKey(me, r.public_key!), msgKeyRaw);
  return { content, keys };
}

/**
 * Decrypt a message. A key entry is either "packed" (wrapped by the sender) or
 * "wrapperId:packed" (re-shared by another member who could already read it).
 * Returns the payload plus the raw message key so it can be shared onward.
 */
export async function decryptMessage(me: Identity, myId: string, senderId: string, getPub: (uid: string) => Promise<string | null | undefined>, content: string, keys: Record<string, string> | null): Promise<{ payload: Payload; raw: Uint8Array<ArrayBuffer> }> {
  const entry = keys?.[myId];
  if (!entry) throw new Error("no key");
  const i = entry.indexOf(":");
  const wrapper = i > 0 ? entry.slice(0, i) : senderId;
  const packed = i > 0 ? entry.slice(i + 1) : entry;
  const pub = wrapper === myId ? me.publicKey : await getPub(wrapper);
  if (!pub) throw new Error("no sender key");
  const raw = await aesDecrypt(await pairKey(me, pub), packed);
  const k = await subtle().importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  return { payload: JSON.parse(dec.decode(await aesDecrypt(k, content))), raw };
}

/** Wrap an already-known message key for members who are missing it. */
export async function shareKey(me: Identity, myId: string, senderId: string, raw: Uint8Array<ArrayBuffer>, recipients: { id: string; public_key: string | null }[]) {
  const out: Record<string, string> = {};
  for (const r of recipients) {
    if (!r.public_key) continue;
    const packed = await aesEncrypt(await pairKey(me, r.public_key), raw);
    out[r.id] = myId === senderId ? packed : `${myId}:${packed}`;
  }
  return out;
}

/** Encrypt a file with a fresh key; returns ciphertext blob and the key to put inside the encrypted message. */
export async function encryptFile(f: File) {
  const raw = rand(32);
  const k = await subtle().importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const packed = await aesEncrypt(k, new Uint8Array(await f.arrayBuffer()));
  return { blob: new Blob([unb64(packed)], { type: "application/octet-stream" }), key: b64(raw) };
}

const fileCache = new Map<string, Promise<string>>();
export function decryptFileUrl(url: string, key: string, mime: string) {
  if (!fileCache.has(url)) {
    fileCache.set(url, (async () => {
      const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
      const k = await subtle().importKey("raw", unb64(key), "AES-GCM", false, ["decrypt"]);
      const plain = await subtle().decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, k, buf.slice(12));
      return URL.createObjectURL(new Blob([plain], { type: mime }));
    })());
  }
  return fileCache.get(url)!;
}
