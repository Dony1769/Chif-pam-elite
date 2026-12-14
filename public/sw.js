// public/sw.js

const CACHE_VERSION = "chifpam-static-v1";
const RUNTIME_CACHE = "chifpam-runtime-v1";
const PRECACHE_URLS = ["/", "/manifest.json", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  if (self.registration.navigationPreload) {
    event.waitUntil(self.registration.navigationPreload.enable());
  }
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isHttp = url.protocol === "http:" || url.protocol === "https:";
  const isSameOrigin = url.origin === self.location.origin;
  const isSupabase = url.hostname.includes("supabase.co");
  const isApi = url.pathname.startsWith("/api/");

  if (!isHttp || isSupabase || isApi) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preloadResponse = await event.preloadResponse;
          if (preloadResponse) return preloadResponse;
          const networkResponse = await fetch(request);
          const cache = await caches.open(RUNTIME_CACHE);
          cache.put(request, networkResponse.clone());
          return networkResponse;
        } catch {
          const cached = await caches.match(request);
          return cached || caches.match("/");
        }
      })()
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && isSameOrigin) {
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, response.clone()));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});

// 2. GESTION DES PUSH (Venant du Serveur / Edge Function)
// Ce code s'exécute quand l'app est FERMÉE et qu'un serveur envoie un push
self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = null;
  try {
    payload = event.data.json();
  } catch {
    return;
  }
  if (!payload) return;

  // CSFMMPH fournit sa propre icône et son propre regroupement ; ChifPam garde
  // son comportement d'origine quand aucun indicateur n'est présent.
  const isCsf = payload.source === "csfmmph";
  const fallbackIcon = isCsf ? "/icons/csf-192.png" : "/icons/icon-192.png";

  event.waitUntil(
    self.registration.showNotification(
      payload.title || (isCsf ? "CSFMMPH" : "CHIF PAM ⚡"),
      {
        body: payload.body || payload.message || "Nouvelle information disponible !",
        icon: payload.icon || fallbackIcon,
        badge: payload.badge || (isCsf ? "/icons/csf-96.png" : "/icons/icon-192.png"),
        vibrate: isCsf ? [120, 60, 120] : [200, 100, 200],
        tag: payload.tag || (isCsf ? "csfmmph" : "chif-pam-notif"),
        renotify: true,
        data: { url: payload.url || (isCsf ? "/csfmmph" : "/client/notifications") },
      }
    )
  );
});

// 3. GESTION DES CLICS (Le plus important pour l'UX)
self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const targetUrl = (notification.data && notification.data.url) || "/client/notifications";

  notification.close();

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      // A. Chercher si un onglet est déjà ouvert
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          if (client.navigate) {
            client.navigate(targetUrl);
          }
          return client.focus();
        }
      }
      // B. Sinon, ouvrir une nouvelle fenêtre
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
