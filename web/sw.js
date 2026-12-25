// Service worker: shows the notifications, also when the site is closed. See supabase/functions/push.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  const m = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(m.title || 'Mawjood', { body: m.body || '', lang: m.lang, dir: m.lang === 'ar' ? 'rtl' : 'ltr',
    icon: 'img/icon-192.png', badge: 'img/badge.png', data: { url: m.url || '#/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.registration.scope).href;
  e.waitUntil((async () => {
    const [page] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!page) return self.clients.openWindow(url);
    await page.navigate(url).catch(() => {});
    return page.focus();
  })());
});
