// Hors ligne : cache de l'appli. Change VERSION à chaque mise à jour des fichiers.
const VERSION = 'muscu-102';
// Scripts appelés avec ?v= (même numéro que VERSION, dans index.html) : une page neuve ne prend jamais un ancien script du cache
const V = '?v=' + VERSION.split('-')[1];
const FILES = ['./', 'index.html', 'test-coros.html', 'watch.js' + V, 'app.js' + V, 'ciqual.js' + V, 'logic.js' + V, 'programme-defaut.js' + V, 'catalogue.js' + V, 'body-data.js' + V, 'body.js' + V, 'manifest.webmanifest', 'icon.svg', 'icone-doigt.svg', 'img/repas-matin.webp', 'img/repas-midi.webp', 'img/repas-soir.webp', 'img/repas-collation.webp', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'fonts/barlow-400.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'fonts/barlowcond-600.woff2', 'fonts/barlowcond-700.woff2'];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Réseau d'abord, en vérifiant auprès du serveur (sinon le navigateur peut mélanger anciens et nouveaux fichiers), cache si hors ligne
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Réseau faible en salle : après 2,5 s sans réponse, le cache. Pas de copie en cache : on attend le réseau.
  const url = e.request.url, ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 2500);
  e.respondWith(fetch(url, { cache: 'no-cache', signal: ctl.signal }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(VERSION).then(c => c.put(url, copy))); }
    return r;
  }).catch(async () => (await caches.match(url)) || fetch(url, { cache: 'no-cache' })).finally(() => clearTimeout(timer)));
});
