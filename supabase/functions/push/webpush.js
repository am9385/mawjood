// Web push without a library: the message is encrypted for one browser (RFC 8291, aes128gcm) and signed with our key (VAPID, RFC 8292).
// Only WebCrypto, so the same file runs on Supabase (Deno) and in the tests (Node). The tests use the example of RFC 8291.
const text = s => new TextEncoder().encode(s);
export const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

const EC = { name: 'ECDH', namedCurve: 'P-256' };
const jwk = (pub, d) => ({ kty: 'EC', crv: 'P-256', x: b64(pub.slice(1, 33)), y: b64(pub.slice(33, 65)), ...(d ? { d } : {}) });
const hkdf = async (salt, ikm, info, bytes) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info },
  await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bytes * 8));

// a new pair of keys -> { pub, priv } in base64url, as browsers and push servers write them
export async function newKeys() {
  const k = await crypto.subtle.generateKey(EC, true, ['deriveBits']);
  return { pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))), priv: (await crypto.subtle.exportKey('jwk', k.privateKey)).d };
}

// message -> the body of the request. salt and keys are given only by the test.
export async function encrypt(message, { p256dh, auth }, salt = crypto.getRandomValues(new Uint8Array(16)), keys = null) {
  const mine = keys ?? await newKeys(), myPub = unb64(mine.pub), theirPub = unb64(p256dh);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirPub, EC, false, []) },
    await crypto.subtle.importKey('jwk', jwk(myPub, mine.priv), EC, false, ['deriveBits']), 256));
  const ikm = await hkdf(unb64(auth), secret, join(text('WebPush: info\0'), theirPub, myPub), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, text('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, ikm, text('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(text(message), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, 65]), myPub, body);              // record size 4096, then our public key
}

// the "Authorization" header: we are the server that this browser gave its address to
export async function vapid(endpoint, { pub, priv, subject }, now = Date.now()) {
  const part = o => b64(text(JSON.stringify(o)));
  const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const key = await crypto.subtle.importKey('jwk', jwk(unb64(pub), priv), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sign = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(head)));
  return `vapid t=${head}.${b64(sign)}, k=${pub}`;
}
