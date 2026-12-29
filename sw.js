// Service worker: shows every incoming push as a notification.
// iOS revokes push permission for web apps that receive a push without showing a notification,
// so the push handler always calls showNotification, even for malformed payloads.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = typeof data.title === 'string' && data.title ? data.title.slice(0, 120) : 'SelfPush';
  const body = typeof data.body === 'string' ? data.body.slice(0, 500) : '';
  let url = './';
  if (typeof data.url === 'string') {
    try {
      const u = new URL(data.url, self.registration.scope);
      if (u.protocol === 'https:') url = u.href;
    } catch { /* ignore invalid url */ }
  }
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      tag: typeof data.tag === 'string' ? data.tag : undefined,
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ('focus' in w) return w.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
