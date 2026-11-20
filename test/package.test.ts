import { afterEach, describe, expect, it, vi } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { LIBRARY } from "../src/context.js";
import { createPushFlow } from "../src/index.js";

describe("npm package", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports the published version with every event", () => {
    expect(LIBRARY.version).toBe(pkg.version);
  });

  it("does nothing during server-side rendering, where there is no window or document", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const sdk = createPushFlow({ apiKey: "pf_pk_test" });

    await sdk.page();
    await sdk.track("add_to_cart", { sku: "A1" });
    await sdk.identify("user-42", { email: "sara@example.com" });
    await sdk.reset();
    await sdk.flush();

    expect(await sdk.subscribeToPush()).toBe("unsupported");
    expect(sdk.getAnonymousId()).toBe("");
    expect(fetch).not.toHaveBeenCalled();
  });
});
