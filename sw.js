// Service worker: shows every incoming push as a notification.
// iOS revokes push permission for web apps that receive a push without showing a notification,
// so the push handler always calls showNotification, even for malformed payloads.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = typeof data.title === 'string' && data.title ? data.title.slice(0, 120) : 'SelfPush';
  const body = typeof data.body === 'string' ? data.body.slice(0, 500) : '';
  const url = typeof data.url === 'string' && data.url.length <= 2048 ? data.url : './';
  event.waitUntil(
    notificationIcon().then((icon) => self.registration.showNotification(title, {
      body,
      icon,
      badge: 'icon-192.png',
      tag: typeof data.tag === 'string' ? data.tag.slice(0, 120) : undefined,
      data: { url },
    })),
  );
});

// app.js stores the icon chosen on the page; only a generated PNG data URL is accepted.
async function notificationIcon() {
  try {
    const scope = new URL(self.registration.scope);
    const cache = await caches.open(`selfpush-settings:${scope.pathname}`);
    const response = await cache.match(new URL('notification-icon', scope).href);
    const icon = response ? await response.text() : '';
    if (icon.length <= 300000 && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(icon)) return icon;
  } catch { /* Use the bundled icon. */ }
  return 'icon-192.png';
}

function clickTarget(value) {
  const scope = self.registration.scope;
  if (typeof value !== 'string') return scope;
  try {
    const url = new URL(value, scope);
    if (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === self.location.origin)) {
      return url.href;
    }
  } catch { /* Fall back to SelfPush for malformed URLs. */ }
  return scope;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = clickTarget(event.notification.data?.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url === url && 'focus' in w) return w.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
