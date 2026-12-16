// Saves all the app's files as one set and always opens from that set, so old
// and new files never mix. It also works offline.
//
// To release an update, change this version here and in index.html, style.css,
// rules.js, app.js and sync.js. Without a new version, phones keep the files they have.
const CACHE_NAME = 'routine-tracker-v16';
const VERSIONED = [
  './index.html',
  './style.css',
  './rules.js',
  './app.js',
  './sync.js',
];
const OTHER = [
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// Downloads everything fresh and checks each file is from this version. If
// anything is missing or old, nothing changes and it tries again later.
async function saveNewSet() {
  const files = await Promise.all([...VERSIONED, ...OTHER].map(async (url) => {
    const response = await fetch(new Request(url, { cache: 'reload' }));
    if (!response.ok) throw new Error(`Could not download ${url}`);
    if (VERSIONED.includes(url)) {
      const versions = (await response.clone().text()).match(/routine-tracker-v\d+/g) || [];
      if (!versions.length || versions.some((v) => v !== CACHE_NAME)) {
        throw new Error(`${url} is from another version`);
      }
    }
    return [url, response];
  }));
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(files.map(([url, response]) => cache.put(url, response)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(saveNewSet().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('routine-tracker-') && k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  const wanted = request.mode === 'navigate' ? './index.html' : request;
  event.respondWith(
    caches.open(CACHE_NAME)
      .then((cache) => cache.match(wanted, { ignoreSearch: true }))
      .then((saved) => saved || fetch(request))
  );
});
