import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPushFlow, type WebOptions } from "../src/index.js";
import { fakeBrowser } from "./browser.js";

const settle = async () => {
  for (let i = 0; i < 10; i++) await vi.advanceTimersByTimeAsync(0);
};

const start = async (options: Partial<WebOptions> = {}) => {
  const sdk = createPushFlow({ apiKey: "pf_pk_test", apiUrl: "https://api.test", autoPageViews: false, inApp: false, ...options });
  await settle();
  return sdk;
};

const cookieValue = (cookie: string | undefined) => cookie?.match(/^pushflow_aid=([^;]*)/)?.[1];

describe("anonymous id cookie", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-15T10:00:00Z"));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("is not written unless asked for", async () => {
    const browser = fakeBrowser();
    await start();
    expect(browser.cookies).toEqual([]);
  });

  it("holds the anonymous id from the first page load, for the whole site, for a year", async () => {
    const browser = fakeBrowser();
    const sdk = await start({ anonymousIdCookie: "pushflow_aid" });
    expect(browser.cookies).toEqual([
      `pushflow_aid=${sdk.getAnonymousId()}; path=/; max-age=31536000; samesite=lax; secure`,
    ]);
  });

  it("follows logout and a change of user", async () => {
    const browser = fakeBrowser();
    const sdk = await start({ anonymousIdCookie: "pushflow_aid" });
    await sdk.identify("user-1");
    await sdk.reset();
    await settle();
    expect(cookieValue(browser.cookies.at(-1))).toBe(sdk.getAnonymousId());

    const beforeSwitch = sdk.getAnonymousId();
    await sdk.identify("user-2");
    await sdk.identify("user-3");
    await settle();
    expect(sdk.getAnonymousId()).not.toBe(beforeSwitch);
    expect(cookieValue(browser.cookies.at(-1))).toBe(sdk.getAnonymousId());
  });

  it("refuses a name that would need escaping", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const browser = fakeBrowser();
    await start({ anonymousIdCookie: "id; domain=evil.example" });
    expect(browser.cookies).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
  });
});
