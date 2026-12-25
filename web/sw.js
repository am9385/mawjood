// Service worker. 1) Without internet the site opens offline.html in place of the browser's error page.
// 2) It shows the notifications, also when the site is closed (see supabase/functions/push).
// Only offline.html is stored. Pages, code and data always come from the internet, so nobody sees an old stock or an old version.
// When offline.html changes, raise the number.
const CACHE = 'mawjood-1';
self.addEventListener('install', e => e.waitUntil((async () => {
  await (await caches.open(CACHE)).add(new Request('offline.html', { cache: 'reload' }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('mawjood-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('offline.html')));
});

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
