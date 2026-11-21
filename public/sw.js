self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  if (!event.data) {
    return;
  }

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'EPL Fantasy Draft', body: event.data.text() };
  }

  const title = payload.title || 'Новый пик в драфте';
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/badge-96.png',
    tag: payload.tag || 'draft-pick',
    renotify: true,
    data: {
      url: payload.url || '/draft',
    },
  };

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        const hasFocusedClient = windowClients.some(
          (client) => client.focused && client.visibilityState === 'visible',
        );
        if (hasFocusedClient) {
          return undefined;
        }
        return self.registration.showNotification(title, options);
      }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = (event.notification.data && event.notification.data.url) || '/draft';
  const absoluteTargetUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin)) {
            return client.focus().then((focused) => {
              if (focused && 'navigate' in focused && focused.url !== absoluteTargetUrl) {
                return focused.navigate(absoluteTargetUrl);
              }
              return focused;
            });
          }
        }
        return self.clients.openWindow(absoluteTargetUrl);
      }),
  );
});
