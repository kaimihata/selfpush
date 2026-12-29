# SelfPush

Send push notifications to your own iPhone (or any Web Push-capable browser) from your own scripts: no app store app, no Apple Developer account, no third-party push service.

SelfPush is a tiny static web app you host on GitHub Pages. You add it to your iPhone Home Screen and tap **Enable notifications**. It shows you a *push subscription*: the address Apple (or your browser vendor) gives your phone. Your script then sends encrypted notifications straight to that address using the included dependency-free Node sender.

```
your script --(encrypted Web Push, signed with your VAPID private key)--> Apple Push service --> your iPhone
           this website is only used once, to create the subscription
```

The website never receives your notifications and has no server, analytics, or cookies.

## Requirements

- iPhone/iPad on iOS/iPadOS 16.4 or later (Safari, added to Home Screen), or any desktop browser with Web Push.
- Node.js 18+ on the machine that sends notifications.

## Setup

1. **Generate keys** (on the sending machine; keep the output file private):

   ```sh
   node tools/send-webpush.mjs --generate-keys ~/selfpush-config.json --subject mailto:you@example.com
   ```

   This prints your VAPID **public** key.

2. **Publish the site**: fork or copy this repo, put the public key in `config.js`, and enable GitHub Pages (Settings > Pages > Deploy from branch > `main` / root).

3. **Subscribe on the phone**: open the Pages URL in Safari > Share > **Add to Home Screen** > open **SelfPush** from the Home Screen > **Enable notifications** > **Copy**.

4. **Save the subscription**: paste the copied JSON into the `subscriptions` array in your private config file.

5. **Send**:

   ```sh
   node tools/send-webpush.mjs --config ~/selfpush-config.json --title "Build" --body "Finished"
   ```

## Payload format

The service worker expects a JSON payload:

```json
{ "title": "string", "body": "string", "url": "https://... (optional)", "tag": "string (optional)" }
```

## Security notes

- **Public:** everything in this repository, including the VAPID public key in `config.js`.
- **Private:** the VAPID private key and your subscription JSON. Keep them out of this repository, issues, logs, and anything shared. With both, someone could send notifications to your phone (they still can't read anything on it).
- Payloads are end-to-end encrypted to your device (RFC 8291); push services can't read them.
- To revoke: open the Home Screen app and tap **Unsubscribe**, or delete the app. Rotating keys requires re-subscribing.
- iOS removes push permission from web apps that receive a push without showing a notification; the service worker always shows one.

## Standards

- [RFC 8030](https://www.rfc-editor.org/rfc/rfc8030) Generic Event Delivery Using HTTP Push
- [RFC 8291](https://www.rfc-editor.org/rfc/rfc8291) Message Encryption for Web Push
- [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292) VAPID
- [WebKit: Web Push for Web Apps on iOS and iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## License

MIT
