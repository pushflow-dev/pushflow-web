/**
 * In-app message model and design tokens shared by the web and React Native SDKs.
 *
 * A message's look is resolved from four layers, each overriding the one before:
 * SDK defaults → workspace theme (dashboard) → the app's own theme (code) → the message's style (campaign).
 * One exception: a `fontFamily` set by the app always wins, because only the app knows which fonts it bundles.
 */

/** Colour tokens of one colour scheme: `#rrggbb` or `#rrggbbaa`. */
export interface InAppPalette {
  surface?: string;
  text?: string;
  muted?: string;
  accent?: string;
  onAccent?: string;
  /** Behind modals; usually translucent. */
  backdrop?: string;
}

export type InAppButtonStyle = "filled" | "outline" | "text";

/** A theme or a message style: every token is optional. */
export interface InAppTheme {
  light?: InAppPalette;
  dark?: InAppPalette;
  /** Corner radius, 0–28. */
  radius?: number;
  /** A font family the app bundles (or the page loads). */
  fontFamily?: string;
  buttonStyle?: InAppButtonStyle;
}

export interface ResolvedInAppTheme {
  scheme: "light" | "dark";
  colors: Required<InAppPalette>;
  radius: number;
  fontFamily: string | null;
  buttonStyle: InAppButtonStyle;
}

export interface InAppButton {
  text: string;
  /** http(s) link or app deep link; null for a button that only closes the message. */
  url: string | null;
  /** `link` reports a click and opens `url`; `dismiss` closes the message. */
  action: "link" | "dismiss";
}

export type InAppFieldValue = string | number | boolean;

/** An in-app message as `GET /v1/sdk/in-app` returns it, already personalized. */
export interface InAppMessage {
  id: string;
  layout: "modal" | "banner";
  title: string;
  body: string;
  imageUrl: string | null;
  /** The first link button, for older SDKs; use {@link inAppButtons}. */
  buttonText: string | null;
  buttonUrl: string | null;
  buttons?: InAppButton[];
  /** The workspace theme. */
  theme?: InAppTheme | null;
  /** This message's overrides. */
  style?: InAppTheme | null;
  /** Key of the app template that draws this message, if any. */
  template?: string | null;
  /** The template's field values. */
  fields?: Record<string, InAppFieldValue> | null;
}

/**
 * The built-in look. Every pair passes WCAG AA (4.5:1): in dark mode the accent is light enough to read as text on
 * the surface, so a filled button's label on it is dark.
 */
export const DEFAULT_IN_APP_THEME = {
  light: { surface: "#ffffff", text: "#1b1f24", muted: "#5b6470", accent: "#3b5bdb", onAccent: "#ffffff", backdrop: "#00000073" },
  dark: { surface: "#1a1e24", text: "#e8eaed", muted: "#a8b0ba", accent: "#5c7cfa", onAccent: "#10131a", backdrop: "#000000a6" },
  radius: 14,
  buttonStyle: "filled",
} as const satisfies InAppTheme;

const COLOR = /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/;
const FONT_FAMILY = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,63}$/;
const BUTTON_STYLES: readonly string[] = ["filled", "outline", "text"];
const TOKENS = ["surface", "text", "muted", "accent", "onAccent", "backdrop"] as const;

export interface InAppThemeLayers {
  workspace?: InAppTheme | null | undefined;
  app?: InAppTheme | null | undefined;
  message?: InAppTheme | null | undefined;
}

/** Resolves the tokens to draw with. Invalid values in any layer are ignored, so a bad token cannot break a view. */
export function resolveInAppTheme(scheme: "light" | "dark", layers: InAppThemeLayers = {}): ResolvedInAppTheme {
  const ordered: Array<InAppTheme | null | undefined> = [DEFAULT_IN_APP_THEME, layers.workspace, layers.app, layers.message];
  const colors = { ...DEFAULT_IN_APP_THEME[scheme] } as Required<InAppPalette>;
  let radius: number = DEFAULT_IN_APP_THEME.radius;
  let buttonStyle: InAppButtonStyle = DEFAULT_IN_APP_THEME.buttonStyle;
  let fontFamily: string | null = null;
  for (const layer of ordered) {
    if (!layer || typeof layer !== "object") continue;
    const palette = layer[scheme];
    if (palette && typeof palette === "object") {
      for (const token of TOKENS) {
        const value = palette[token];
        if (typeof value === "string" && COLOR.test(value)) colors[token] = value;
      }
    }
    if (typeof layer.radius === "number" && Number.isFinite(layer.radius) && layer.radius >= 0 && layer.radius <= 28) {
      radius = layer.radius;
    }
    if (typeof layer.buttonStyle === "string" && BUTTON_STYLES.includes(layer.buttonStyle)) buttonStyle = layer.buttonStyle;
    if (typeof layer.fontFamily === "string" && FONT_FAMILY.test(layer.fontFamily)) fontFamily = layer.fontFamily;
  }
  const appFont = layers.app?.fontFamily;
  if (typeof appFont === "string" && FONT_FAMILY.test(appFont)) fontFamily = appFont;
  return { scheme, colors, radius, fontFamily, buttonStyle };
}

/** The message's buttons; messages from older backends carry a single `buttonText`/`buttonUrl` button. */
export function inAppButtons(message: InAppMessage): InAppButton[] {
  if (Array.isArray(message.buttons)) {
    return message.buttons.filter((b): b is InAppButton => !!b && typeof b.text === "string").slice(0, 2);
  }
  return message.buttonText ? [{ text: message.buttonText, url: message.buttonUrl, action: "link" }] : [];
}
