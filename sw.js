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
  const title = typeof data.title === 'string' ? data.title.slice(0, 120) : '';
  const body = typeof data.body === 'string' ? data.body.slice(0, 500) : '';
  const url = typeof data.url === 'string' && data.url.length <= 2048 ? data.url : './';
  event.waitUntil(
    savedSettings().then(({ icon, name }) => self.registration.showNotification(title || name, {
      body,
      icon,
      badge: 'icon-192.png',
      tag: typeof data.tag === 'string' ? data.tag.slice(0, 120) : undefined,
      data: { url },
    })),
  );
});

// app.js stores the icon and name chosen on the page. Only a generated PNG data URL is accepted
// as the icon, and the name is treated as plain text.
async function savedSettings() {
  const settings = { icon: 'icon-192.png', name: 'SelfPush' };
  try {
    const scope = new URL(self.registration.scope);
    const cache = await caches.open(`selfpush-settings:${scope.pathname}`);
    const read = async (file) => {
      const response = await cache.match(new URL(file, scope).href);
      return response ? response.text() : '';
    };
    const icon = await read('notification-icon');
    if (icon.length <= 300000 && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(icon)) settings.icon = icon;
    const name = (await read('notification-name')).replace(/\p{Cc}/gu, ' ').trim().slice(0, 60);
    if (name) settings.name = name;
  } catch { /* Use the bundled defaults. */ }
  return settings;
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
