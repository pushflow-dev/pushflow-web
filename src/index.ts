import { fetchTransport, type InAppTheme, type Properties, resolveInAppTheme, PushFlowClient } from "./core/index.js";
import { browserContext, pageContext } from "./context.js";
import { validCookieName, writeIdCookie } from "./cookie.js";
import { type InAppEvent, type InAppMessage, type InAppTemplate, showInApp, showTemplate } from "./inapp.js";
import { PushRegistration, subscribeToPush, type PushResult } from "./push.js";
import { browserStorage } from "./storage.js";

export interface WebOptions {
  /** Public key of the workspace (`pf_pk_...`). */
  apiKey: string;
  /** Backend origin. */
  apiUrl?: string;
  /** Track page views on single-page-app navigation (history API). Default true. */
  autoPageViews?: boolean;
  /** Fetch and show in-app messages on page views (default true), and how they look. */
  inApp?: boolean | WebInAppOptions;
  /** Path of the service worker on your site, for Web Push. Default "/pushflow-sw.js". */
  serviceWorkerPath?: string;
  /**
   * Also keep the anonymous id in a first-party cookie of this name (letters, digits, `-` and `_`), for your own
   * server: events it sends through the server API with this `anonymousId` land on this visitor's profile. The
   * cookie follows logout and user changes. Off by default.
   */
  anonymousIdCookie?: string;
  flushAt?: number;
  flushInterval?: number;
}

export interface WebInAppOptions {
  /**
   * The site's design tokens. They override the workspace theme; a campaign's own style overrides them, except
   * `fontFamily`, which always comes from here when set.
   */
  theme?: InAppTheme;
  /** Draw the built-in messages in the page's font. Default false. */
  inheritFont?: boolean;
  /** Functions that draw messages of the dashboard's templates, by template key. */
  templates?: Record<string, InAppTemplate>;
}

export interface PushFlow {
  track(event: string, properties?: Properties): Promise<void>;
  page(properties?: Properties): Promise<void>;
  identify(userId?: string | null, traits?: Properties, options?: { userHash?: string }): Promise<void>;
  reset(): Promise<void>;
  flush(): Promise<void>;
  subscribeToPush(): Promise<PushResult>;
  getAnonymousId(): string;
}

const IN_APP_INTERVAL = 30_000;

/**
 * Server-side rendering (Next.js, Nuxt, ...) evaluates the app's modules without a browser. There the SDK does
 * nothing, so it can be created at module level; the same module creates the real SDK in the browser.
 */
function serverPushFlow(): PushFlow {
  return {
    track: async () => undefined,
    page: async () => undefined,
    identify: async () => undefined,
    reset: async () => undefined,
    flush: async () => undefined,
    subscribeToPush: async () => "unsupported",
    getAnonymousId: () => "",
  };
}

export function createPushFlow(options: WebOptions): PushFlow {
  if (typeof window === "undefined" || typeof document === "undefined") return serverPushFlow();
  const apiUrl = (options.apiUrl ?? "https://api.pushflow.ir").replace(/\/+$/, "");
  const storage = browserStorage();
  const client = new PushFlowClient({
    apiKey: options.apiKey,
    apiUrl,
    storage,
    transport: fetchTransport(),
    context: browserContext,
    ...(options.flushAt ? { flushAt: options.flushAt } : {}),
    ...(options.flushInterval ? { flushInterval: options.flushInterval } : {}),
  });
  const pushOptions = { apiUrl, apiKey: options.apiKey, serviceWorkerPath: options.serviceWorkerPath ?? "/pushflow-sw.js" };
  const pushRegistration = new PushRegistration(pushOptions, storage, () => client.getAnonymousId());
  let lastInAppCheck = 0;
  let showing = false;
  // The message on screen: who it was fetched for, and how to remove it.
  let shown: { anonymousId: string; close: () => void } | undefined;
  const idCookie = options.anonymousIdCookie;
  if (idCookie !== undefined && !validCookieName(idCookie)) {
    console.warn("[pushflow] anonymousIdCookie must be 1-64 letters, digits, '-' or '_'; no cookie is written.");
  }
  const syncIdCookie = (anonymousId: string) => {
    if (idCookie) writeIdCookie(idCookie, anonymousId);
  };

  // Logout or another user: the push subscription follows the new identity, and a message fetched for the previous
  // visitor is removed. In-app messages are fetched again on the next page view (targeting may have changed).
  client.onIdentityChange(({ anonymousId }) => {
    syncIdCookie(anonymousId);
    lastInAppCheck = 0;
    if (shown && shown.anonymousId !== anonymousId) {
      shown.close();
      shown = undefined;
      showing = false;
    }
    void pushRegistration.sync();
  });
  // Also on load: retries a move that failed (offline) and moves subscriptions made by older SDK versions.
  void client.whenReady().then(() => {
    syncIdCookie(client.getAnonymousId());
    return pushRegistration.sync();
  });

  // Leaving the page: hand what is queued to sendBeacon, which survives unload (fetch may be cancelled).
  const flushOnHide = () => {
    if (document.visibilityState !== "hidden" || typeof navigator.sendBeacon !== "function") return;
    const beacon = client.takeForBeacon();
    if (beacon && !navigator.sendBeacon(beacon.url, new Blob([beacon.body], { type: "text/plain" }))) {
      client.requeue(beacon.body);
    }
  };
  document.addEventListener("visibilitychange", flushOnHide);
  window.addEventListener("pagehide", flushOnHide);

  const reportInApp = (id: string, anonymousId: string) => (event: InAppEvent) => {
    void fetch(`${apiUrl}/v1/sdk/in-app/${encodeURIComponent(id)}/events`, {
      method: "POST",
      credentials: "omit",
      keepalive: true,
      headers: { "Content-Type": "application/json", "X-PushFlow-Key": options.apiKey },
      body: JSON.stringify({ anonymousId, type: event }),
    }).catch(() => undefined);
    if (event !== "viewed") {
      showing = false;
      shown = undefined;
    }
  };

  const inAppOptions: WebInAppOptions = typeof options.inApp === "object" ? options.inApp : {};
  const templates = inAppOptions.templates ?? {};
  const templateKeys = Object.keys(templates).filter((k) => /^[a-z][a-z0-9-]{0,47}$/.test(k)).sort();
  const templateQuery = templateKeys.length ? `&templates=${encodeURIComponent(templateKeys.join(","))}` : "";

  const show = (message: InAppMessage, anonymousId: string) => {
    const scheme = window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const theme = resolveInAppTheme(scheme, { workspace: message.theme, app: inAppOptions.theme, message: message.style });
    const template = message.template ? templates[message.template] : undefined;
    const report = reportInApp(message.id, anonymousId);
    const draw = () => {
      if (template) {
        try {
          return showTemplate(message, template, report, theme);
        } catch {
          // A failing template must not leave the message stuck: fall back to the built-in view.
        }
      }
      return showInApp(message, report, { theme, inheritFont: inAppOptions.inheritFont === true });
    };
    shown = { anonymousId, close: draw() };
  };

  const checkInApp = async () => {
    if (options.inApp === false || showing || Date.now() - lastInAppCheck < IN_APP_INTERVAL) return;
    lastInAppCheck = Date.now();
    await client.whenReady();
    const anonymousId = client.getAnonymousId();
    try {
      const response = await fetch(`${apiUrl}/v1/sdk/in-app?anonymousId=${encodeURIComponent(anonymousId)}${templateQuery}`, {
        credentials: "omit",
        headers: { "X-PushFlow-Key": options.apiKey },
      });
      if (!response.ok) return;
      const messages = (await response.json()) as InAppMessage[];
      const first = messages[0];
      // Skipped if the visitor logged out while the request was in flight: the message was for the previous one.
      if (first && document.body && anonymousId === client.getAnonymousId()) {
        showing = true;
        show(first, anonymousId);
      }
    } catch {
      // offline: try again on the next page view
    }
  };

  const api: PushFlow = {
    track: (event, properties) => client.track(event, properties),
    async page(properties) {
      await client.page({ ...pageContext(), ...properties });
      void checkInApp();
    },
    identify: (userId, traits, identifyOptions) => client.identify(userId, traits, identifyOptions),
    reset: () => client.reset(),
    flush: () => client.flush(),
    getAnonymousId: () => client.getAnonymousId(),
    async subscribeToPush() {
      await client.whenReady();
      const anonymousId = client.getAnonymousId();
      const result = await subscribeToPush({ ...pushOptions, anonymousId });
      if (result === "subscribed") await pushRegistration.registered(anonymousId);
      return result;
    },
  };

  if (options.autoPageViews !== false) {
    let lastPath = window.location.pathname + window.location.search;
    const onNavigate = () => {
      const path = window.location.pathname + window.location.search;
      if (path !== lastPath) {
        lastPath = path;
        void api.page();
      }
    };
    for (const method of ["pushState", "replaceState"] as const) {
      const original = history[method].bind(history);
      history[method] = (...args: Parameters<History["pushState"]>) => {
        original(...args);
        onNavigate();
      };
    }
    window.addEventListener("popstate", onNavigate);
  }

  return api;
}

export type { PushResult } from "./push.js";
export type { InAppMessage, InAppTemplate, InAppTemplateActions } from "./inapp.js";
export type { InAppTheme, ResolvedInAppTheme } from "./core/index.js";
