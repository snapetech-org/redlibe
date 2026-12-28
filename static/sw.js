// Only public assets and a fixed signed-out document can enter this cache.
const VERSION = "redlibe-shell-5";
const FILES = ["/offline.html", "/style.css", "/i18n.js", "/library.js", "/manifest.json", "/Inter.var.woff2", "/logo.png", "/favicon.ico"];
self.addEventListener("install", event => event.waitUntil((async()=>{
	const cache = await caches.open(VERSION);
	await cache.addAll(FILES.map(path=>new Request(path,{credentials:"omit",cache:"reload"})));
	await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil((async()=>{
	for (const key of await caches.keys()) {
		if ((key.startsWith("redlibe-shell-") && key !== VERSION) || key === "redlib-static-v1") await caches.delete(key);
	}
	await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
	const request = event.request;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin || request.method !== "GET") return;
	if (request.mode === "navigate") {
		if (url.pathname.startsWith("/auth/")) return;
		event.respondWith(fetch(request).catch(async()=> (await caches.open(VERSION)).match("/offline.html")));
	} else if (FILES.includes(url.pathname)) {
		event.respondWith(fetch(request).catch(async()=> (await caches.open(VERSION)).match(url.pathname)));
	}
});
