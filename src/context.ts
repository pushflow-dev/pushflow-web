import type { Properties } from "./core/index.js";

export const LIBRARY = { name: "pushflow-web", version: "1.0.1" } as const;
const UTM = ["source", "medium", "campaign", "term", "content"] as const;

/** UTM parameters of the landing URL, kept for the session so later events stay attributed. */
function campaign(): Record<string, string> | undefined {
  const params = new URLSearchParams(window.location.search);
  const found: Record<string, string> = {};
  for (const key of UTM) {
    const value = params.get(`utm_${key}`);
    if (value) {
      found[key === "campaign" ? "name" : key] = value.slice(0, 200);
    }
  }
  try {
    if (Object.keys(found).length > 0) {
      window.sessionStorage.setItem("pf_campaign", JSON.stringify(found));
      return found;
    }
    const saved = window.sessionStorage.getItem("pf_campaign");
    return saved ? (JSON.parse(saved) as Record<string, string>) : undefined;
  } catch {
    return Object.keys(found).length > 0 ? found : undefined;
  }
}

export function pageContext(): Record<string, string> {
  return {
    url: window.location.href.slice(0, 2000),
    path: window.location.pathname,
    search: window.location.search.slice(0, 1000),
    title: document.title.slice(0, 300),
    referrer: document.referrer.slice(0, 2000),
  };
}

export function browserContext(): Properties {
  const context: Properties = {
    library: LIBRARY,
    page: pageContext(),
    locale: navigator.language,
    screen: { width: window.screen.width, height: window.screen.height },
  };
  try {
    context["timezone"] = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // older browsers
  }
  const utm = campaign();
  if (utm) {
    context["campaign"] = utm;
  }
  return context;
}
