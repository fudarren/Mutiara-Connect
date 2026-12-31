self.addEventListener("push", (event) => {
  if (!event.data) return;
  const alert = event.data.json();
  event.waitUntil(self.registration.showNotification(alert.title, {
    body: alert.body,
    icon: "/Mutiara-Connect-Logo.png",
    tag: alert.id,
    requireInteraction: alert.urgent,
    data: { href: alert.href },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.href, self.location.origin);
  if (url.origin === self.location.origin) event.waitUntil(self.clients.openWindow(url.href));
});
