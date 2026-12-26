import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import vm from "node:vm";
import { syncBrandAssets } from "../scripts/sync-brand-assets.mjs";

const root = new URL("../", import.meta.url);
const base = new URL("https://example.invalid/iron/");
const read = (path) => readFile(new URL(path, root), "utf8");

async function workerHarness() {
  const handlers = new Map();
  const deleted = [];
  const hits = [];
  const network = [];
  const sentinel = { source: "offline-cache" };
  let name;
  let shell;
  let requestCacheModes;
  const context = {
    URL,
    Request,
    self: {
      location: { href: new URL("service-worker.js", base).href },
      addEventListener: (type, handler) => handlers.set(type, handler),
      clients: { claim: async () => {} },
    },
    caches: {
      open: async (key) => {
        name = key;
        return {
          addAll: async (requests) => {
            requestCacheModes = Array.from(requests, request => request.cache);
            shell = Array.from(requests, request => './' + request.url.slice(base.href.length));
          },
          match: async (key) => { hits.push(key); return sentinel; },
        };
      },
      keys: async () => [name, "iron-pwa-shell-old-audit", "another-app-cache"],
      delete: async (key) => { deleted.push(key); },
    },
    fetch: async (request) => { network.push(request); return { source: "network" }; },
  };
  vm.runInNewContext(await read("service-worker.js"), context);
  let install;
  handlers.get("install")({ waitUntil: (promise) => { install = promise; } });
  await install;
  return { handlers, context, deleted, hits, network, sentinel, shell, name, requestCacheModes };
}

test("GitHub Pages: .nojekyll пустой, HTML и ES Modules используют пути внутри /iron/", async () => {
  assert.equal((await stat(new URL(".nojekyll", root))).size, 0);
  const html = await read("index.html");
  for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (path.startsWith("#")) continue;
    assert.ok(path.startsWith("./"), `Non-relative HTML resource: ${path}`);
    assert.ok(new URL(path, base).href.startsWith(base.href));
    await stat(new URL(path, root));
  }
  const modules = ["src/ui/builder.js", "src/domain/builder.js", "src/storage/builder-store.js", "src/domain/id.js", "src/ui/home.js", "src/ui/shell-geometry.js", "design-system/components/navigation-icons.js", "src/data/workout-templates.js", "src/domain/workout-template.js", "src/ui/prescription.js", "src/ui/viewport.js", "design-system/components/bottom-navigation.js", "src/app.js", "src/domain/session.js", "src/domain/progress.js", "src/domain/history.js", "src/domain/analytics.js", "src/ui/analytics.js", "src/ui/routes.js", "src/ui/history.js", "src/ui/format.js", "src/storage/session-store.js", "src/data/exercises.js", "src/data/recovery-program.js"];
  modules.push("src/domain/actual.js", "src/ui/actual.js", "src/ui/history-state.js", "src/ui/exercise-library.js");
  for (const module of modules) for (const [, path] of (await read(module)).matchAll(/\bfrom\s+["']([^"']+)["']/g)) {
    assert.ok(path.startsWith("."), `External module: ${path}`);
    const url = new URL(path, new URL(module, base));
    assert.ok(url.href.startsWith(base.href));
    await stat(new URL(url.href.slice(base.href.length), root));
  }
});

test("manifest, иконки и метатеги iOS готовы к /iron/", async () => {
  const manifest = JSON.parse(await read("manifest.webmanifest"));
  for (const field of ["id", "start_url", "scope"]) assert.equal(new URL(manifest[field], base).href, base.href);
  assert.equal(manifest.display, "standalone");
  assert.deepEqual(manifest.icons.map(({ sizes, purpose }) => [sizes, purpose]), [
    ["192x192", "any"], ["512x512", "any"],
    ["192x192", "maskable"], ["512x512", "maskable"],
  ]);
  for (const icon of manifest.icons) {
    const data = await readFile(new URL(icon.src, root));
    assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(`${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`, icon.sizes);
  }
  const apple = await readFile(new URL("assets/icons/apple-touch-icon.png", root));
  assert.equal(apple.readUInt32BE(16), 180);
  assert.equal(apple.readUInt32BE(20), 180);
  const html = await read("index.html");
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  assert.doesNotMatch(html, /name="apple-mobile-web-app-status-bar-style"/);
  assert.match(html, /name="apple-mobile-web-app-title" content="IRON"/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\.\/assets\/icons\/apple-touch-icon.png"/);
  assert.match(await read("styles/main.css"), /env\(safe-area-inset-bottom\)/);
});

test("Service Worker устанавливает все ресурсы оболочки в пределах /iron/", async () => {
  const worker = await workerHarness();
  assert.ok(worker.requestCacheModes.every(mode => mode === 'reload'), 'Installation must bypass stale HTTP resources');
  assert.equal(new Set(worker.shell).size, worker.shell.length);
  const html = await read("index.html");
  const manifest = JSON.parse(await read("manifest.webmanifest"));
  const resources = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => match[1]).filter((path) => !path.startsWith("#"));
  for (const path of [...resources, ...manifest.icons.map((icon) => icon.src)]) {
    assert.ok(worker.shell.includes(path), `Missing shell resource: ${path}`);
  }
  for (const path of worker.shell) {
    assert.ok(path.startsWith("./"));
    assert.ok(new URL(path, base).href.startsWith(base.href));
    await stat(new URL(path, root));
  }
  for (const path of ["./src/domain/actual.js", "./src/ui/actual.js", "./src/data/workout-templates.js", "./src/domain/workout-template.js", "./src/ui/prescription.js", "./src/ui/viewport.js", "./design-system/components/bottom-navigation.js", "./design-system/tokens/index.css", "./src/app.js", "./src/data/exercises.js", "./src/data/recovery-program.js", "./src/domain/session.js", "./src/domain/progress.js", "./src/domain/history.js", "./src/domain/analytics.js", "./src/ui/analytics.js", "./src/ui/routes.js", "./src/ui/history.js", "./src/ui/format.js", "./src/storage/session-store.js", "./manifest.webmanifest"]) {
    assert.ok(worker.shell.includes(path));
  }
  assert.ok(worker.shell.includes("./src/ui/history-state.js"));
  assert.match(await read("src/app.js"), /serviceWorker\.register\("\.\/service-worker\.js"\)/);
});

test("публикуемые бренд-ассеты совпадают с утверждёнными оригиналами дизайн-системы", async () => {
  await syncBrandAssets(true);
});

test("Service Worker отдаёт офлайн прямую hash-ссылку и не перехватывает чужие пути", async () => {
  const worker = await workerHarness();
  let response;
  worker.handlers.get("fetch")({
    request: { method: "GET", url: new URL("?source=home#/recovery/lower-back-pelvis", base).href },
    respondWith: (promise) => { response = promise; },
  });
  assert.equal(await response, worker.sentinel);
  assert.deepEqual(worker.hits, [base.href]);
  assert.equal(worker.network.length, 0);
  for (const request of [
    { method: "GET", url: "https://example.invalid/another-site/" },
    { method: "GET", url: "https://elsewhere.invalid/iron/" },
    { method: "POST", url: base.href },
  ]) worker.handlers.get("fetch")({ request, respondWith: () => assert.fail("Unexpected interception") });
});

test("обновление Service Worker удаляет только старые кеши проекта и не обращается к данным занятий", async () => {
  const worker = await workerHarness();
  let activation;
  worker.handlers.get("activate")({ waitUntil: (promise) => { activation = promise; } });
  await activation;
  assert.deepEqual(worker.deleted, ["iron-pwa-shell-old-audit"]);
  const source = await read("service-worker.js");
  assert.doesNotMatch(source, /localStorage|SESSION_STORAGE_KEY|\.clear\(/);
  assert.doesNotMatch(source, /skipWaiting\(/);
});
