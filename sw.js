// Service worker: makes the app work offline once it has been opened one time.
// Strategy: answer from the cache right away, and refresh the cache in the background,
// so changes you publish show up the next time the app is opened.
// If you add or rename a file, add it to FILES and bump CACHE.
var CACHE = "learn-english-v3";
var FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/styles.css",
  "js/app.js",
  "data/phrasal-verbs.js",
  "data/meanings-en.js",
  "data/verbs.js",
  "data/verb-pictures.js",
  "data/verb-forms.js",
  "data/ipa.js",
  "data/pronunciation.js",
  "data/dictionary.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png"
];

self.addEventListener("install", function (ev) {
  ev.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }));
  self.skipWaiting();
});

self.addEventListener("activate", function (ev) {
  ev.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (ev) {
  var req = ev.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  var cacheP = caches.open(CACHE);
  var cachedP = cacheP.then(function (c) { return c.match(req, { ignoreSearch: true }); });
  var freshP = cacheP.then(function (c) {
    return fetch(req).then(function (res) {
      if (res && res.ok) return c.put(req, res.clone()).then(function () { return res; });
      return res;
    });
  });
  ev.respondWith(cachedP.then(function (cached) { return cached || freshP; }));
  ev.waitUntil(freshP.catch(function () { /* offline: the cached copy is used */ }));
});
