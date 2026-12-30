# Security policy

## Reporting a vulnerability

Use GitHub's [private vulnerability reporting](https://github.com/kaimihata/selfpush/security/advisories/new) (**Security > Report a vulnerability**). Include the affected browser, version, steps to reproduce and impact. Don't open a public issue or include real private keys, subscriptions or notification contents.

## What SelfPush protects

The static host serves the app, not the pushes. Your sender encrypts the payload for your device and sends it to the browser's push service (such as Apple's or Google's). The service can see delivery metadata, but not the plaintext. The subscription is bound to the VAPID public key used to create it; sending requires the matching private key and the subscription.

Only a public key belongs in `config.js`, the key field or the URL fragment. Keep the sender's keys file and subscription JSON out of Git, web roots, logs and screenshots. If exposed, unsubscribe, generate a fresh key pair, re-enable with the new public key and replace the sender's subscription.

## What it doesn't protect

The browser decrypts each push and gives the plaintext to the site's service worker. The operator of the hosted site could publish code that reads notifications or replaces a subscription with one bound to another key. Installed devices can receive that code when the browser updates the worker. There is no cryptographic fix for an untrusted receiver. Self-host reviewed code under your control to remove trust in the maintainer.

Notifications may appear on a lock screen. Don't send secrets, passwords or one-time codes. Treat notification links as untrusted even when they use HTTPS.

The page loads only local resources and uses a CSP meta tag. GitHub Pages doesn't support custom HTTP response headers. In particular, `frame-ancestors` cannot be enforced via a meta tag, and the page's meta policy does not set response headers for the service worker. Use a host that supports custom headers if you need those controls.

## Maintainer checklist (manual)

- [ ] Enable two-factor authentication on the maintainer account with a passkey or hardware security key.
- [ ] Protect the Pages branch (`main`): require pull requests, prohibit direct pushes and force pushes, and disallow bypasses.
- [ ] Enable GitHub private vulnerability reporting.
- [ ] Mark the repository as a template.
- [ ] Keep automatic merging off for dependency pull requests. Review updates before publishing.
