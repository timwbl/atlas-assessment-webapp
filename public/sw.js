const CACHE_NAME = "atlas-mobile-ux-630-1";
const APP_SHELL = [
  "/manifest.webmanifest",
  "/atlas-logo.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("atlas-mobile-") && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never store a checkout, payment return or an outdated version of the legal pages.
  if (["/abo", "/datenschutz", "/nutzungsbedingungen"].includes(url.pathname)) return;

  if (request.mode === "navigate") {
    if (/^\/(admin|auth|api)(\/|$)/.test(url.pathname) || url.searchParams.has("token")) return;
    respond(event,networkFirst(request, "/"));
    return;
  }

  // Next.js build assets are content-hashed and managed by the browser/CDN.
  // Caching them here can keep an old deploy alive and cause ChunkLoadError
  // when a previously opened page requests a chunk that no longer exists.
  if (url.pathname.startsWith("/_next/")) return;

  if (url.pathname === "/api/assessments/summaries") {
    respond(event,networkFirst(request));
    return;
  }

  if (
    url.pathname.startsWith("/assets/")
    || url.pathname === "/atlas-logo.svg"
    || url.pathname === "/manifest.webmanifest"
  ) {
    respond(event,cacheFirst(request));
  }
});

// Register both promises synchronously. Only the network result is on the
// rendering path. The worker stays alive to finish optional disk writes.
function respond(event, job) {
  event.respondWith(job.then(result=>result.response));
  event.waitUntil(job.then(result=>result.background).catch(()=>undefined));
}

// A later no-store response must also remove a still-pending older write.
const writes = new Map();
function persist(request,response) {
  const url=request.url;
  const store=response.ok && !request.headers.has("Authorization") &&
    !/\b(?:no-store|private)\b/i.test(response.headers.get("cache-control") || "");
  const copy=store ? response.clone() : null;
  const task=Promise.resolve(writes.get(url)).then(async ()=>{
    const cache=await caches.open(CACHE_NAME);
    if (copy) await cache.put(request,copy);
    else await cache.delete(request);
  }).catch(()=>undefined).finally(()=>{
    if (writes.get(url)===task) writes.delete(url);
  });
  writes.set(url,task);
  return task;
}

async function lookup(request) {
  try {
    await writes.get(request.url);
    return await (await caches.open(CACHE_NAME)).match(request);
  } catch { return undefined; }
}

async function networkFirst(request, fallbackPath) {
  let response;
  try {
    response=await fetch(request);
  } catch {
    const hit=await lookup(request) || (fallbackPath && await lookup(new Request(new URL(fallbackPath,request.url))));
    if (!hit) return {response:Response.error()};
    if (fallbackPath) return {response:hit};
    const headers=new Headers(hit.headers);
    headers.set("X-Atlas-Cache","offline");
    return {response:new Response(hit.body,{status:hit.status,statusText:hit.statusText,headers})};
  }
  return {response,background:persist(request,response)};
}

async function cacheFirst(request) {
  const cached=await lookup(request);
  if (cached) {
    // Shell files are already refreshed at install. Revalidate other assets
    // without blocking their current use, even on a flaky connection.
    if (APP_SHELL.includes(new URL(request.url).pathname)) return {response:cached};
    return {response:cached,background:fetch(request).then(res=>persist(request,res))};
  }
  const response=await fetch(request);
  return {response,background:persist(request,response)};
}
