const CACHE_PREFIX = "iron-pwa-shell-";
const CACHE_NAME = `${CACHE_PREFIX}v22`;
const APP_SHELL = [
  "./src/domain/id.js",
  "./src/ui/home.js",
  "./src/ui/shell-geometry.js",
  "./design-system/components/navigation-icons.js",
  "./design-system/assets/navigation/home-inactive.svg",
  "./design-system/assets/navigation/home-active.svg",
  "./design-system/assets/navigation/workouts-inactive.svg",
  "./design-system/assets/navigation/workouts-active.svg",
  "./design-system/assets/navigation/progress-inactive.svg",
  "./design-system/assets/navigation/progress-active.svg",
  "./design-system/assets/navigation/settings-inactive.svg",
  "./design-system/assets/navigation/settings-active.svg",
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles/main.css",
  "./src/app.js",
  "./src/domain/builder.js",
  "./src/storage/builder-store.js",
  "./src/ui/builder.js",
  "./src/data/workout-templates.js",
  "./src/domain/workout-template.js",
  "./src/ui/prescription.js",
  "./src/ui/history-state.js",
  "./src/data/exercises.js",
  "./src/data/recovery-program.js",
  "./src/domain/session.js",
  "./src/domain/actual.js",
  "./src/ui/actual.js",
  "./src/domain/progress.js",
  "./src/domain/history.js",
  "./src/ui/history.js",
  "./src/ui/format.js",
  "./src/domain/analytics.js",
  "./src/ui/analytics.js",
  "./src/ui/routes.js",
  "./src/ui/viewport.js",
  "./src/storage/session-store.js",
  "./assets/icons/icon.svg",
  "./assets/icons/apple-touch-icon.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/favicon.svg",
  "./assets/icons/favicon.ico",
  "./assets/icons/logo-horizontal.svg",
  "./assets/icons/maskable-192.png",
  "./assets/icons/maskable-512.png",
  "./src/domain/exercise-catalog.js",
  "./src/storage/exercise-catalog-store.js",
  "./src/ui/exercise-library.js",
  "./src/ui/exercise-library.css",
  "./design-system/tokens/index.css",
  "./design-system/tokens/tokens.css",
  "./design-system/tokens/fonts.css",
  "./design-system/components/index.css",
  "./design-system/components/bottom-navigation.js",
  "./design-system/assets/fonts/Manrope-Variable.ttf",
  "./design-system/assets/fonts/IBMPlexSans-Variable.ttf",
  "./design-system/assets/brand/icon.svg",
];

self.addEventListener("install", (event) => {
  // A new shell must not inherit stale resources from the browser's HTTP cache.
  const requests = APP_SHELL.map(path => new Request(new URL(path, self.location.href), { cache: "reload" }));
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(requests)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

const shellUrls = new Set(APP_SHELL.map((path) => new URL(path, self.location.href).href));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Параметры не меняют статическую оболочку, но не расширяют список кешируемых файлов.
  url.search = "";
  url.hash = "";
  if (event.request.method !== "GET" || !shellUrls.has(url.href)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(url.href)) || fetch(event.request);
  })());
});
