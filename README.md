# SelfPush

Send notifications from your own scripts to your phone or browser. SelfPush is a static subscription page and a dependency-free Node.js sender. You don't need an App Store app, an Apple Developer account or a SelfPush backend.

```
your sender  -- encrypted Web Push -->  Apple / Google push service  -->  your device
```

## Requirements

- iPhone/iPad on iOS/iPadOS 16.4 or later (Safari, added to Home Screen), or any desktop browser with Web Push.
- Node.js 18+ on the machine that sends notifications.

## Two ways to use SelfPush

For either option, **generate keys locally** on your sending machine. From a copy of this repo, run the following with your own contact address:

```sh
node tools/send-webpush.mjs --generate-keys ~/selfpush-config.json --subject mailto:you@example.com
```

This prints **only the VAPID public key**. The file contains the private key. Keep it outside the repo and outside any directory served on the web. Never paste that file or the private key into the site.

### Use the hosted site with your own key

1. Open `https://kaimihata.github.io/selfpush/#key=<public key>` on your phone, replacing `<public key>` with the printed value. Alternatively, paste it into the [hosted page](https://kaimihata.github.io/selfpush/). Browsers don't send the `#` fragment to the server.
2. Optional: under **Home Screen name and icon**, enter the name you want under the icon. The preview shows how it appears on an iPhone notification. Pick an emoji, text or image for your icon.
3. On iPhone or iPad, use Safari > **Share** > **Add to Home Screen**. Check the suggested name, tap **Add**, then launch the app from your Home Screen. The installed app may have separate storage. If the fingerprint doesn't match the first and last eight characters of your key, paste the public key again in the app.
4. Check the fingerprint, tap **Enable notifications**, allow notifications, then tap **Copy**. Your sender needs this subscription JSON.

### Self-host

1. Use this repo as a template to create your own repository (or copy it).
2. Set `vapidPublicKey` in `config.js` to your **public** key and commit it.
3. In **Settings > Pages**, choose **Deploy from a branch** > `main` > `/ (root)`. Open your Pages URL, add it to the Home Screen on iOS, check the fingerprint, enable notifications and copy the subscription as above.

The page saves a key supplied by fragment or text field in `localStorage`. A fragment takes priority over a saved key. `config.js` is only the fallback when neither is set. An invalid key blocks enabling instead of silently using the default.

### What you can customize

- **Public key:** the `#key=` fragment or the key field, as above.
- **Icon:** pick it on the page before **Add to Home Screen**. iPhone and iPad show the Home Screen icon on notifications and ignore per-notification icons. To change the icon later, delete the app and add it again; this ends the old subscription. Chrome and other browsers that display notification icons use your choice for new notifications, but their installed-app icon stays the default. The page crops images to a 180 × 180 square and keeps them in this browser.
- **Home Screen name:** enter up to 30 characters before installing. The page saves your choice in this browser and sets the page title, Apple title and install manifest to suggest that name. Clearing the field restores `SelfPush`. Safari lets you edit the suggestion before tapping **Add**. This doesn't rename an existing install.
- **Each notification:** your sender sets the title, body, tap URL and optional tag (see [Payload format](#payload-format)).

To change the default icons when self-hosting, replace `apple-touch-icon.png`, `icon-192.png` and `icon-512.png`.

### Send a notification

Paste the copied JSON **object** into the `subscriptions` array in `~/selfpush-config.json` on the sender. Keep subscriptions private too. Then run:

```sh
node tools/send-webpush.mjs --config ~/selfpush-config.json --title "Build" --body "Finished"
```

The sender only posts to `https:` endpoints and doesn't follow redirects. Use `--title` to describe the event. For example, if you saved the app as **Copilot**, the command above produces **Build** / **from Copilot** / **Finished** on iPhone. iOS adds the “from” line using the saved Home Screen name. The notification title is separate and defaults to `SelfPush` if omitted.

One Home Screen install holds one key. Enabling a different key invalidates the old subscription. Replace the old JSON in your sender with the new copy and use the matching key pair. To revoke a subscription, tap **Unsubscribe**.

## Trust model

The hosted site **never receives your notifications**. Your sender encrypts each payload for the device and sends it directly to the browser vendor's push service. A subscription is bound to the VAPID public key used when subscribing. Only a sender with the matching private key and the subscription can send to it.

The browser decrypts the push and hands **plaintext** to the site's service worker. Whoever controls the hosted code could read that content or change the app to substitute another key when subscribing. Updates can reach installed phones when the browser updates the service worker. Neither encryption nor the fingerprint can protect you from code that controls the receiving end.

**Self-host if you don't want to trust the maintainer.** Control and review the code and updates you publish. Don't send secrets, passwords or one-time codes. See [SECURITY.md](SECURITY.md) for limits and private reporting.

## Payload format

The service worker expects a JSON payload:

```json
{ "title": "string", "body": "string", "url": "https://... (optional)", "tag": "string (optional)" }
```

The worker always requests a visible notification, even for malformed pushes. It treats title and body as text (up to 120 and 500 characters). A notification with the same `tag` replaces an earlier one in browsers that support tags. On click it accepts HTTPS or same-origin HTTP URLs; other targets fall back to SelfPush. The payload can't set the icon; the worker uses the icon chosen on the page.

## Standards

- [RFC 8030](https://www.rfc-editor.org/rfc/rfc8030) Generic Event Delivery Using HTTP Push
- [RFC 8291](https://www.rfc-editor.org/rfc/rfc8291) Message Encryption for Web Push
- [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292) VAPID
- [WebKit: Web Push for Web Apps on iOS and iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## License

MIT
