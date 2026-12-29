/* ইক্বরা ইসলামিক মাদরাসা — নোটিফিকেশন Service Worker
   শুধু নোটিফিকেশন দেখানো ও ক্লিকে পেজ ফোকাস/ওপেন করার কাজ করে;
   কোনো ফেচ/ক্যাশ হস্তক্ষেপ নেই। */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var data = event.notification.data || {};
  var url = data.url || '/';
  event.waitUntil((async function () {
    var all = [];
    try { all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); } catch (e) {}
    for (var i = 0; i < all.length; i++) {
      var c = all[i];
      try {
        if (c && c.focus) {
          await c.focus();
          if (c.navigate) { await c.navigate(url); return; }
          return;
        }
      } catch (e) {}
    }
    if (self.clients.openWindow) return self.clients.openWindow(url);
  })());
});
