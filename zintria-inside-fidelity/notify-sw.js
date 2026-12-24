/* Zintria swap eviction worker — Phase 4 swap asset (prepared 21 Dec 2026).
 *
 * NOT part of the clean build and NOT registered by it. At the swap this
 * file is served at /ui/notify-sw.js — the exact script URL the legacy
 * build registered (notify.js / zd2-oq12.js register
 * '/ui/notify-sw.js?v=20261119-pwa3', scope '/ui/') — so every returning
 * device's routine update check picks it up as the replacement worker.
 *
 * Pattern: the standard self-destructing ("kill switch") service worker
 * (Chrome's documented remedy for removing a worker: a replacement worker
 * with no fetch handler that deletes the caches and unregisters itself;
 * see web.dev / Chrome service-worker lifecycle guidance).
 *
 * Behaviour: skipWaiting on install; on activate, delete every
 * 'zintria-shell-*' cache (including zintria-shell-v57), unregister this
 * registration, and navigate open window clients back to their own URL so
 * they reload uncontrolled, served by the network — i.e. the clean build.
 * No fetch handler: while this worker is alive it intercepts nothing.
 */
self.addEventListener('install', function () {
  self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.filter(function (k) {
      return k.indexOf('zintria-shell-') === 0;
    }).map(function (k) { return caches.delete(k); }));
    await self.registration.unregister();
    var tabs = await self.clients.matchAll({ type: 'window' });
    tabs.forEach(function (t) { t.navigate(t.url); });
  })());
});
