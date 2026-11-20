import { createPushFlow, type PushFlow } from "./index.js";

/**
 * Entry of the drop-in bundle. The install snippet defines `window.pushflow` as an array that records calls made
 * before this file loads, plus `key` and `apiUrl`. This replaces it with the real SDK and replays the calls in order.
 */
type Stub = unknown[][] & { key?: string; apiUrl?: string; loaded?: boolean; options?: Record<string, unknown> };

declare global {
  interface Window {
    pushflow?: Stub | (PushFlow & { loaded: true });
  }
}

const stub = (window.pushflow ?? []) as Stub;
if (!stub.loaded) {
  if (!stub.key) {
    console.warn("[pushflow] Missing API key; see the install snippet in the dashboard.");
  } else {
    const sdk = createPushFlow({ ...(stub.options ?? {}), apiKey: stub.key, ...(stub.apiUrl ? { apiUrl: stub.apiUrl } : {}) });
    const queued = Array.from(stub);
    window.pushflow = Object.assign(sdk, { loaded: true as const });
    for (const [method, ...args] of queued) {
      const fn = (sdk as unknown as Record<string, (...a: unknown[]) => unknown>)[method as string];
      if (typeof fn === "function") {
        void Promise.resolve(fn(...args)).catch((error: unknown) => console.warn("[pushflow]", error));
      }
    }
  }
}
