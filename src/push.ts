import type { Storage } from "./core/index.js";

export type PushResult = "subscribed" | "denied" | "unsupported" | "unavailable";

export interface PushOptions {
  apiUrl: string;
  apiKey: string;
  serviceWorkerPath: string;
}

/** The anonymous id this browser's subscription was last registered with; absent until this SDK registers one. */
export const REGISTERED_KEY = "pf_push_anonymous_id";

function keyBytes(base64url: string): Uint8Array {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function encode(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  let binary = "";
  new Uint8Array(buffer).forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function supported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** Attaches the subscription to the profile of `anonymousId` (moving it off any other profile). */
async function register(options: PushOptions, anonymousId: string, subscription: PushSubscription): Promise<boolean> {
  const response = await fetch(`${options.apiUrl}/v1/sdk/push/subscriptions`, {
    method: "POST",
    credentials: "omit",
    headers: { "X-PushFlow-Key": options.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      anonymousId,
      endpoint: subscription.endpoint,
      keys: { p256dh: encode(subscription.getKey("p256dh")), auth: encode(subscription.getKey("auth")) },
    }),
  });
  return response.ok;
}

/**
 * Asks for notification permission and subscribes this browser. The site must serve pushflow-sw.js from its own
 * origin (browsers only accept same-origin service workers).
 */
export async function subscribeToPush(options: PushOptions & { anonymousId: string }): Promise<PushResult> {
  if (!supported()) {
    return "unsupported";
  }
  const headers = { "X-PushFlow-Key": options.apiKey };
  const config = (await (await fetch(`${options.apiUrl}/v1/sdk/config`, { headers, credentials: "omit" })).json()) as {
    webPush: { publicKey: string } | null;
  };
  if (!config.webPush) {
    return "unavailable";
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return "denied";
  }
  const registration = await navigator.serviceWorker.register(options.serviceWorkerPath, { scope: "/" });
  await navigator.serviceWorker.ready;
  const key = keyBytes(config.webPush.publicKey);
  const subscription = (await registration.pushManager.getSubscription())
    ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key.buffer as ArrayBuffer }));
  return (await register(options, options.anonymousId, subscription)) ? "subscribed" : "unavailable";
}

/**
 * Keeps this browser's push subscription on the visitor's current anonymous id, as the mobile SDK does with its
 * installation: after a logout (new anonymous id) the subscription leaves the previous user, so a shared browser
 * stops showing their notifications. It never asks for permission, and only moves a subscription this SDK
 * registered or one held by PushFlow's service worker (subscriptions made before the SDK recorded them).
 */
export class PushRegistration {
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly options: PushOptions,
    private readonly storage: Storage,
    private readonly anonymousId: () => string,
  ) {}

  /** Registers the subscription again if the anonymous id changed since it was last sent; failures retry next time. */
  sync(): Promise<void> {
    return this.enqueue(() => this.run());
  }

  /** Records a registration made by {@link subscribeToPush}, then catches up if the identity changed meanwhile. */
  registered(anonymousId: string): Promise<void> {
    return this.enqueue(async () => {
      await this.storage.set(REGISTERED_KEY, anonymousId);
      await this.run();
    });
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(task).catch(() => undefined);
    return this.queue;
  }

  private async run(): Promise<void> {
    const anonymousId = this.anonymousId();
    const last = await this.storage.get(REGISTERED_KEY);
    if (last === anonymousId || !supported() || Notification.permission !== "granted") {
      return;
    }
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (!registration || (last === null && !this.isPushFlowWorker(registration))) {
      return;
    }
    const subscription = await registration.pushManager.getSubscription();
    if (subscription && (await register(this.options, anonymousId, subscription))) {
      await this.storage.set(REGISTERED_KEY, anonymousId);
    }
  }

  private isPushFlowWorker(registration: ServiceWorkerRegistration): boolean {
    const script = (registration.active ?? registration.waiting ?? registration.installing)?.scriptURL;
    return script !== undefined
      && new URL(script).pathname === new URL(this.options.serviceWorkerPath, window.location.href).pathname;
  }
}
