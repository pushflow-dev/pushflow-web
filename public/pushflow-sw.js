/* PushFlow Web Push service worker. Serve this file from the root of your site: https://your-site/pushflow-sw.js */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data;
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : "" };
  }
  const options = {
    body: data.body || "",
    icon: data.icon,
    image: data.image,
    tag: data.tag,
    dir: "auto",
    data: { url: data.url },
  };
  const shown = self.registration.showNotification(data.title || "", options);
  // Impression tracking: a signed pixel URL, no credentials.
  const tracked = data.openUrl ? fetch(data.openUrl, { mode: "no-cors", credentials: "omit" }).catch(() => undefined) : Promise.resolve();
  event.waitUntil(Promise.all([shown, tracked]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url;
  if (!url) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url === url && "focus" in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
