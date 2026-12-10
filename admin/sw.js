/*
 * Admin service worker: shows phone notifications (Settings > Notifications, Figma 58:2).
 * The server sends { title, body, url, tag }; tapping a notification opens that page of the admin.
 * It does not cache anything, so the admin is always loaded fresh.
 */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Chez Professional', {
    body: data.body || '',
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    icon: '/assets/favicon-192.png',
    badge: '/assets/favicon-192.png',
    data: { url: data.url || '/admin/' }
  }));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = new URL((event.notification.data && event.notification.data.url) || '/admin/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].url.indexOf('/admin') !== -1 && 'focus' in list[i]) {
        list[i].postMessage({ open: url });
        return list[i].focus();
      }
    }
    return self.clients.openWindow(url);
  }));
});
