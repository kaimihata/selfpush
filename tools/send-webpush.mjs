#!/usr/bin/env node
// Dependency-free Web Push sender (RFC 8291 aes128gcm payload encryption + RFC 8292 VAPID).
//
// Usage:
//   node send-webpush.mjs --config <path> --title "..." --body "..." [--url "..."]
//   node send-webpush.mjs --generate-keys <path> --subject mailto:you@example.com
//
// Config file (keep it private; never commit it):
//   { "subject": "mailto:...", "publicKey": "<b64url>", "privateKey": "<b64url>",
//     "subscriptions": [ { "endpoint": "https://...", "keys": { "p256dh": "...", "auth": "..." } } ] }

import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const unb64u = (s) => Buffer.from(String(s).replace(/=+$/, ''), 'base64url');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[a.slice(2)] = true;
    else { out[a.slice(2)] = next; i++; }
  }
  return out;
}

export function generateVapidKeys() {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)]);
  return { publicKey: b64u(pub), privateKey: jwk.d };
}

function vapidPrivateKeyObject(publicKeyB64u, privateKeyB64u) {
  const pub = unb64u(publicKeyB64u);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID public key must be a 65-byte uncompressed P-256 point');
  return crypto.createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', d: privateKeyB64u, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
  });
}

export function vapidAuthorization(endpoint, { subject, publicKey, privateKey }, ttlSeconds = 3600) {
  const aud = new URL(endpoint).origin;
  const header = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + ttlSeconds, sub: subject }));
  const signingInput = `${header}.${claims}`;
  const sig = crypto.sign('sha256', Buffer.from(signingInput), {
    key: vapidPrivateKeyObject(publicKey, privateKey),
    dsaEncoding: 'ieee-p1363',
  });
  return `vapid t=${signingInput}.${b64u(sig)}, k=${publicKey}`;
}

// RFC 8291: encrypt a payload for a push subscription using the aes128gcm content encoding.
export function encryptPayload(payload, { p256dh, auth }) {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  if (uaPublic.length !== 65) throw new Error('subscription p256dh must be 65 bytes');
  if (authSecret.length !== 16) throw new Error('subscription auth secret must be 16 bytes');

  const salt = crypto.randomBytes(16);
  const as = crypto.createECDH('prime256v1');
  as.generateKeys();
  const asPublic = as.getPublicKey();
  const ecdhSecret = as.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));

  const plaintext = Buffer.concat([Buffer.from(payload), Buffer.from([2])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, ciphertext]);
}

export async function sendNotification(subscription, payload, vapid, { ttl = 3600, urgency = 'high' } = {}) {
  if (new URL(subscription.endpoint).protocol !== 'https:') throw new Error('subscription endpoint must use https');
  const res = await fetch(subscription.endpoint, {
    method: 'POST',
    // A push service has no reason to redirect; never forward the signed request elsewhere.
    redirect: 'manual',
    headers: {
      TTL: String(ttl),
      Urgency: urgency,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      Authorization: vapidAuthorization(subscription.endpoint, vapid),
    },
    body: encryptPayload(payload, subscription.keys),
    signal: AbortSignal.timeout(15000),
  });
  return { status: res.status, text: res.ok ? '' : (await res.text()).slice(0, 300) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args['generate-keys']) {
    const path = args['generate-keys'];
    if (typeof path !== 'string') throw new Error('--generate-keys requires a local file path');
    if (fs.existsSync(path)) throw new Error(`refusing to overwrite existing config: ${path}`);
    if (!args.subject || !/^(mailto:|https:\/\/)/.test(args.subject)) throw new Error('--subject must be mailto: or https:');
    const keys = generateVapidKeys();
    fs.writeFileSync(path, JSON.stringify({ subject: args.subject, ...keys, subscriptions: [] }, null, 2),
      { flag: 'wx', mode: 0o600 });
    console.log(keys.publicKey);
    return;
  }

  if (!args.config) throw new Error('--config is required');
  let config;
  try {
    config = JSON.parse(fs.readFileSync(args.config, 'utf8'));
  } catch (e) {
    // JSON.parse errors quote part of the file, which holds the private key.
    throw e instanceof SyntaxError ? new Error(`config file is not valid JSON: ${args.config}`) : e;
  }
  const subs = config.subscriptions ?? [];
  if (subs.length === 0) throw new Error('no subscriptions in config');

  const payload = JSON.stringify({
    title: args.title || 'SelfPush',
    body: args.body || '',
    ...(args.url ? { url: args.url } : {}),
    ts: Date.now(),
  });

  let failures = 0;
  for (const sub of subs) {
    const host = new URL(sub.endpoint).host;
    try {
      const r = await sendNotification(sub, payload, config);
      const ok = r.status >= 200 && r.status < 300;
      if (!ok) failures++;
      const hint = r.status === 404 || r.status === 410 ? ' (subscription expired; re-subscribe on the phone)'
        : r.status >= 300 && r.status < 400 ? ' (redirect not followed)' : '';
      console.log(`${host} -> ${r.status}${hint}${r.text ? ' ' + r.text : ''}`);
    } catch (e) {
      failures++;
      console.log(`${host} -> error: ${e.message}`);
    }
  }
  process.exitCode = failures ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
