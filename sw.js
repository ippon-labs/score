// Ippon Score（剣道スコア）：オフラインで使うための保存（ファイルを変えたら版の番号を上げる）
// 方針：保存してある画面をすぐに出し、裏でネットから新しい版を取ってきて次回に使う
const CACHE = "ippon-score-v7";
const CORE = ["./", "./index.html"];
const EXTRA = ["./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-180.png"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // 古い保存を使わず、必ずネットから最新を取って保存する
    await Promise.all(CORE.map(async u => { const r = await fetch(new Request(u, { cache: "reload" })); if (!r.ok) throw new Error(u); await c.put(u, r); }));
    await Promise.all(EXTRA.map(u => fetch(new Request(u, { cache: "reload" })).then(r => r.ok && c.put(u, r)).catch(() => {})));
  })());
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// 画面を開いたとき：裏で最新の画面を取り（手元の写しを使わずに確認）、中身が変わっていれば画面に知らせる
async function checkUpdate(cached) {
  if (self.navigator && self.navigator.onLine === false) return;
  try {
    const res = await fetch("./index.html", { cache: "no-cache" });
    if (!res.ok || res.redirected) return;
    const [a, b] = await Promise.all([cached.text(), res.clone().text()]);
    if (a === b) return;
    const c = await caches.open(CACHE);
    await c.put("./index.html", res.clone()); await c.put("./", res);
    const list = await self.clients.matchAll({ type: "window" });
    list.forEach(cl => cl.postMessage({ type: "updated" }));
  } catch (e) {}
}
// ネットから取って保存する（失敗しても何もしない）
function refresh(req, key) {
  // 電波がないと分かっているときは、ネットにつなごうとしない（iPhoneの「機内モードをオフに」の表示を減らす）
  if (self.navigator && self.navigator.onLine === false) return Promise.resolve(null);
  return fetch(req).then(res => {
    if (res && res.ok && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key || req, copy)); }
    return res;
  }).catch(() => null);
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // アプリを開くとき：保存してある画面をすぐ出す（電波の有無を待たない）
  if (req.mode === "navigate" && url.origin === location.origin) {
    e.respondWith((async () => {
      const cached = (await caches.match("./index.html")) || (await caches.match("./"));
      if (cached) { e.waitUntil(checkUpdate(cached.clone())); return cached; }
      const res = await refresh(req, "./index.html");
      return res || new Response("<h1>Offline</h1>", { headers: { "Content-Type": "text/html" } });
    })());
    return;
  }

  // それ以外（アイコン、文字など）：保存があればそれを使い、裏で更新
  e.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) { e.waitUntil(refresh(req)); return cached; }
    const res = await refresh(req);
    return res || new Response("", { status: 504 });
  })());
});
