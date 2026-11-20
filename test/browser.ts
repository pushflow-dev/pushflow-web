import { vi } from "vitest";

/** Just enough of an element for in-app templates: attributes, children and removal. */
export class FakeElement {
  readonly attributes = new Map<string, string>();
  children: FakeElement[] = [];
  parent: FakeElement | undefined;
  readonly style = { setProperty: () => undefined };

  constructor(readonly tagName: string) {}

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  appendChild<T extends FakeElement>(child: T): T {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  remove(): void {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((child) => child !== this);
      this.parent = undefined;
    }
  }
}

export interface BrowserOptions {
  permission?: NotificationPermission;
  /** Script URL of the service worker registered at "/"; null for none. Default: PushFlow's. */
  worker?: string | null;
  /** Whether that worker already holds a push subscription. Default true. */
  subscribed?: boolean;
  /** Messages `GET /v1/sdk/in-app` returns. */
  inApp?: unknown[];
}

export interface Request {
  path: string;
  body: Record<string, unknown> | undefined;
}

const PUSHFLOW_WORKER = "https://shop.example/pushflow-sw.js";
const VAPID_KEY = btoa(String.fromCharCode(...new Uint8Array(65).fill(4))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * Installs a fake browser on the globals: localStorage, a service worker registration with an optional push
 * subscription, notification permission, a DOM body for in-app messages, and a backend that records requests.
 * It survives "reloads": create the SDK again and it finds the same storage and subscription.
 */
export function fakeBrowser(options: BrowserOptions = {}) {
  const requests: Request[] = [];
  const failing = new Set<string>();
  const storage = new Map<string, string>();
  const body = new FakeElement("body");
  let permission: NotificationPermission = options.permission ?? "granted";
  let worker = options.worker === undefined ? PUSHFLOW_WORKER : options.worker;
  const newSubscription = () => ({
    endpoint: "https://push.example/send/1",
    getKey: (name: string) => new Uint8Array(name === "p256dh" ? 65 : 16).fill(1).buffer,
  });
  let subscription = options.subscribed === false ? null : newSubscription();
  let inAppGate: Promise<void> = Promise.resolve();

  const registration = {
    get active() {
      return worker ? { scriptURL: worker } : null;
    },
    waiting: null,
    installing: null,
    pushManager: {
      getSubscription: async () => subscription,
      subscribe: async () => (subscription = newSubscription()),
    },
  };
  const requestPermission = vi.fn(async () => {
    if (permission === "default") permission = "granted";
    return permission;
  });
  const location = { href: "https://shop.example/account", protocol: "https:", pathname: "/account", search: "" };
  const cookies: string[] = [];

  vi.stubGlobal("window", {
    location,
    screen: { width: 1280, height: 800 },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, String(value)),
      removeItem: (key: string) => void storage.delete(key),
    },
    sessionStorage: { getItem: () => null, setItem: () => undefined },
    addEventListener: () => undefined,
    PushManager: class {},
    Notification: {},
  });
  vi.stubGlobal("document", {
    title: "Account",
    referrer: "",
    visibilityState: "visible",
    body,
    addEventListener: () => undefined,
    createElement: (tag: string) => new FakeElement(tag),
    set cookie(value: string) {
      cookies.push(value);
    },
  });
  vi.stubGlobal("navigator", {
    language: "fa-IR",
    sendBeacon: () => true,
    serviceWorker: {
      register: vi.fn(async (path: string) => {
        worker = new URL(path, location.href).href;
        return registration;
      }),
      ready: Promise.resolve(registration),
      getRegistration: vi.fn(async () => (worker ? registration : undefined)),
    },
  });
  vi.stubGlobal("Notification", {
    get permission() {
      return permission;
    },
    requestPermission,
  });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    requests.push({ path, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined });
    if (failing.has(path)) return new Response(null, { status: 503 });
    if (path === "/v1/sdk/config") return Response.json({ webPush: { publicKey: VAPID_KEY } });
    if (path === "/v1/sdk/in-app") {
      await inAppGate;
      return Response.json(options.inApp ?? []);
    }
    return new Response(null, { status: path === "/v1/sdk/batch" ? 202 : 204 });
  }));

  return {
    storage,
    body,
    /** Every `document.cookie` assignment, oldest first. */
    cookies,
    failing,
    requestPermission,
    /** Bodies of the requests sent to `path`, oldest first. */
    to: (path: string) => requests.filter((r) => r.path === path).map((r) => r.body!),
    /** Holds `GET /v1/sdk/in-app` responses until the returned function is called. */
    holdInApp(): () => void {
      let release = () => undefined as void;
      inAppGate = new Promise((resolve) => (release = resolve));
      return release;
    },
  };
}
