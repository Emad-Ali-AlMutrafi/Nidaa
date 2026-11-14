self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          try {
            const clientPath = new URL(client.url).pathname;
            const targetPath = new URL(targetUrl, self.location.origin).pathname;
            if (clientPath === targetPath && 'focus' in client) {
              return client.focus();
            }
          } catch {
            if ('focus' in client) {
              return client.focus();
            }
          }
        }

        if (clientList.length > 0 && 'focus' in clientList[0]) {
          return clientList[0].focus();
        }

        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
