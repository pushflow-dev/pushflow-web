import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPushFlow, type InAppTemplate, type WebOptions } from "../src/index.js";
import { REGISTERED_KEY } from "../src/push.js";
import { type FakeElement, fakeBrowser } from "./browser.js";

const SUBSCRIPTIONS = "/v1/sdk/push/subscriptions";
const IN_APP_EVENTS = "/v1/sdk/in-app/m1/events";

const settle = async () => {
  for (let i = 0; i < 10; i++) await vi.advanceTimersByTimeAsync(0);
};

const start = async (options: Partial<WebOptions> = {}) => {
  const sdk = createPushFlow({ apiKey: "pf_pk_test", apiUrl: "https://api.test", autoPageViews: false, inApp: false, ...options });
  await settle();
  return sdk;
};

describe("Web SDK logout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-13T10:00:00Z"));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe("Web Push", () => {
    it("moves the subscription to the new anonymous id at logout, without asking for permission again", async () => {
      const browser = fakeBrowser({ permission: "default", worker: null, subscribed: false });
      const sdk = await start();
      expect(await sdk.subscribeToPush()).toBe("subscribed");
      const subscribedAs = sdk.getAnonymousId();
      expect(browser.to(SUBSCRIPTIONS)).toEqual([expect.objectContaining({ anonymousId: subscribedAs })]);

      await sdk.identify("user-1");
      await settle();
      // First login: the anonymous profile becomes the user's, so the subscription is already in the right place.
      expect(browser.to(SUBSCRIPTIONS)).toHaveLength(1);

      await sdk.reset();
      await settle();
      const moved = browser.to(SUBSCRIPTIONS);
      expect(moved).toHaveLength(2);
      expect(moved[1]).toMatchObject({ anonymousId: sdk.getAnonymousId(), endpoint: moved[0]!["endpoint"] });
      expect(sdk.getAnonymousId()).not.toBe(subscribedAs);
      expect(browser.requestPermission).toHaveBeenCalledTimes(1);
      expect(browser.storage.get(REGISTERED_KEY)).toBe(sdk.getAnonymousId());
    });

    it("moves the subscription off the previous user when another user logs in without logout", async () => {
      const browser = fakeBrowser({ permission: "default", worker: null, subscribed: false });
      const sdk = await start();
      await sdk.subscribeToPush();
      await sdk.identify("user-1");
      const user1 = sdk.getAnonymousId();
      await sdk.identify("user-2");
      await settle();
      expect(sdk.getAnonymousId()).not.toBe(user1);
      expect(browser.to(SUBSCRIPTIONS).at(-1)).toMatchObject({ anonymousId: sdk.getAnonymousId() });
    });

    it("adopts a subscription made by an older SDK version once, when the page loads", async () => {
      const browser = fakeBrowser();
      const sdk = await start();
      expect(browser.to(SUBSCRIPTIONS)).toEqual([expect.objectContaining({ anonymousId: sdk.getAnonymousId() })]);
      await start();
      expect(browser.to(SUBSCRIPTIONS)).toHaveLength(1);
    });

    it("leaves the subscription of another service worker alone", async () => {
      const browser = fakeBrowser({ worker: "https://shop.example/firebase-messaging-sw.js" });
      const sdk = await start();
      await sdk.reset();
      await settle();
      expect(browser.to(SUBSCRIPTIONS)).toEqual([]);
    });

    it("does nothing without notification permission", async () => {
      const browser = fakeBrowser({ permission: "denied" });
      const sdk = await start();
      await sdk.reset();
      await settle();
      expect(browser.to(SUBSCRIPTIONS)).toEqual([]);
      expect(browser.requestPermission).not.toHaveBeenCalled();
    });

    it("retries a move that failed on the next page load", async () => {
      const browser = fakeBrowser({ permission: "default", worker: null, subscribed: false });
      const sdk = await start();
      await sdk.subscribeToPush();
      browser.failing.add(SUBSCRIPTIONS);
      await sdk.reset();
      await settle();
      expect(browser.to(SUBSCRIPTIONS)).toHaveLength(2);
      expect(browser.storage.get(REGISTERED_KEY)).not.toBe(sdk.getAnonymousId());

      browser.failing.clear();
      const reloaded = await start();
      expect(reloaded.getAnonymousId()).toBe(sdk.getAnonymousId());
      expect(browser.to(SUBSCRIPTIONS).at(-1)).toMatchObject({ anonymousId: reloaded.getAnonymousId() });
      expect(browser.storage.get(REGISTERED_KEY)).toBe(reloaded.getAnonymousId());
    });
  });

  describe("in-app messages", () => {
    const message = { id: "m1", layout: "modal", title: "Your order", body: "", imageUrl: null, buttonText: null,
      buttonUrl: null, template: "promo" };
    const promo: InAppTemplate = () => document.createElement("div");

    it("removes a message shown to the previous visitor at logout, without reporting a dismissal", async () => {
      const browser = fakeBrowser({ inApp: [message] });
      const sdk = await start({ inApp: { templates: { promo } } });
      await sdk.page();
      await settle();
      const body = document.body as unknown as FakeElement;
      expect(body.children).toHaveLength(1);

      await sdk.reset();
      await settle();
      expect(body.children).toHaveLength(0);
      expect(browser.to(IN_APP_EVENTS)).toEqual([{ anonymousId: expect.any(String), type: "viewed" }]);
    });

    it("does not show a message fetched for a visitor who logged out meanwhile", async () => {
      const browser = fakeBrowser({ inApp: [message] });
      const sdk = await start({ inApp: { templates: { promo } } });
      const release = browser.holdInApp();
      await sdk.page();
      await sdk.reset();
      release();
      await settle();
      expect((document.body as unknown as FakeElement).children).toHaveLength(0);
      expect(browser.to(IN_APP_EVENTS)).toEqual([]);
    });
  });
});
