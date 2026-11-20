/**
 * Renders in-app messages inside a closed Shadow DOM, so the host page's CSS cannot break them and theirs
 * cannot leak out. Message text is always inserted as text (never HTML), and links must be http(s). The look comes
 * from typed design tokens (workspace theme, the site's theme, the message's style), applied as CSS custom
 * properties through the CSSOM, so no token can inject CSS.
 */
import { inAppButtons, type InAppMessage, type ResolvedInAppTheme } from "./core/index.js";

export type { InAppMessage } from "./core/index.js";

export type InAppEvent = "viewed" | "clicked" | "dismissed";

export interface ShowOptions {
  theme: ResolvedInAppTheme;
  /** Use the page's font (the `font-family` around the message) instead of the theme's or the default. */
  inheritFont: boolean;
}

const STYLE = `
:host { all: initial; }
.backdrop { position: fixed; inset: 0; background: var(--pf-backdrop); display: grid; place-items: center; z-index: 2147483646; }
.card { font-family: var(--pf-font); background: var(--pf-surface); color: var(--pf-text); border-radius: var(--pf-radius);
  box-shadow: 0 12px 40px rgb(0 0 0 / 0.25); padding: 24px; max-width: min(92vw, 380px); text-align: center; position: relative; }
.banner { position: fixed; inset-inline: 12px; top: 12px; z-index: 2147483646; font-family: var(--pf-font);
  background: var(--pf-surface); color: var(--pf-text); border-radius: var(--pf-radius); box-shadow: 0 8px 24px rgb(0 0 0 / 0.2);
  padding: 12px 16px; display: flex; gap: 12px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
h2 { margin: 0 0 8px; font-size: 18px; }
p { margin: 0 0 16px; line-height: 1.7; font-size: 14px; color: var(--pf-muted); }
.banner p { margin: 0; }
img { max-width: 100%; border-radius: calc(var(--pf-radius) * 0.6); margin-bottom: 12px; }
.actions { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.cta { font: inherit; border-radius: min(var(--pf-radius), 20px); padding: 10px 20px; cursor: pointer;
  background: none; color: var(--pf-accent); border: 1.5px solid transparent; }
.cta.filled { background: var(--pf-accent); color: var(--pf-on-accent); }
.cta.outline { border-color: var(--pf-accent); }
.close { position: absolute; top: 8px; inset-inline-end: 8px; font: inherit; font-size: 20px; line-height: 1; background: none;
  border: 0; cursor: pointer; color: var(--pf-muted); padding: 4px 8px; }
.banner .close { position: static; }
button:focus-visible { outline: 2px solid var(--pf-accent); outline-offset: 2px; }
`;

const DEFAULT_FONT = "Vazirmatn, Tahoma, system-ui, sans-serif";

/** Sets the tokens on the host element; the CSSOM drops any value that is not a single valid declaration value. */
function applyTheme(host: HTMLElement, { theme, inheritFont }: ShowOptions): void {
  const { colors } = theme;
  const vars: Record<string, string> = {
    "--pf-surface": colors.surface,
    "--pf-text": colors.text,
    "--pf-muted": colors.muted,
    "--pf-accent": colors.accent,
    "--pf-on-accent": colors.onAccent,
    "--pf-backdrop": colors.backdrop,
    "--pf-radius": `${theme.radius}px`,
    "--pf-font": inheritFont ? "inherit" : theme.fontFamily ? `"${theme.fontFamily}", ${DEFAULT_FONT}` : DEFAULT_FONT,
  };
  for (const [name, value] of Object.entries(vars)) host.style.setProperty(name, value);
  if (inheritFont) {
    // `all: initial` on the host stops inheritance; read the page's font where the message is attached instead.
    host.style.setProperty("--pf-font", getComputedStyle(document.body).fontFamily || DEFAULT_FONT);
  }
}

function safeUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, window.location.href);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Shows the message; returns a function that removes it without reporting anything (e.g. at logout). */
export function showInApp(message: InAppMessage, report: (event: InAppEvent) => void, options: ShowOptions): () => void {
  const host = document.createElement("div");
  host.setAttribute("data-pushflow", "in-app");
  applyTheme(host, options);
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = STYLE;
  root.appendChild(style);

  const modal = message.layout !== "banner";
  const container = document.createElement("div");
  container.className = modal ? "card" : "banner";
  container.setAttribute("role", modal ? "dialog" : "region");
  container.setAttribute("aria-modal", String(modal));
  container.setAttribute("aria-label", message.title);
  container.setAttribute("dir", "auto");
  container.tabIndex = -1;

  const close = () => {
    document.removeEventListener("keydown", onKey);
    host.remove();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      report("dismissed");
      close();
    }
  };

  const closeButton = document.createElement("button");
  closeButton.className = "close";
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "بستن");
  closeButton.textContent = "×";
  closeButton.addEventListener("click", () => {
    report("dismissed");
    close();
  });

  const image = safeUrl(message.imageUrl);
  if (image && modal) {
    const img = document.createElement("img");
    img.src = image;
    img.alt = "";
    container.appendChild(img);
  }
  const content = document.createElement("div");
  const title = document.createElement(modal ? "h2" : "strong");
  title.textContent = message.title;
  content.append(title);
  if (message.body) {
    const body = document.createElement("p");
    body.textContent = message.body;
    content.append(body);
  }
  container.appendChild(content);

  const buttons = inAppButtons(message);
  if (buttons.length) {
    const actions = document.createElement("div");
    actions.className = "actions";
    buttons.forEach((button, index) => {
      const cta = document.createElement("button");
      // The first button takes the theme's button style; a second one is drawn quieter (as text).
      cta.className = `cta ${index === 0 ? options.theme.buttonStyle : "text"}`;
      cta.type = "button";
      cta.textContent = button.text;
      const target = safeUrl(button.url);
      cta.addEventListener("click", () => {
        if (button.action === "dismiss") {
          report("dismissed");
          close();
          return;
        }
        report("clicked");
        close();
        if (target) window.location.assign(target);
      });
      actions.appendChild(cta);
    });
    container.appendChild(actions);
  }
  container.appendChild(closeButton);

  if (modal) {
    const backdrop = document.createElement("div");
    backdrop.className = "backdrop";
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) {
        report("dismissed");
        close();
      }
    });
    backdrop.appendChild(container);
    root.appendChild(backdrop);
  } else {
    root.appendChild(container);
  }
  document.addEventListener("keydown", onKey);
  document.body.appendChild(host);
  container.focus();
  report("viewed");
  return close;
}

/** What a site's template function gets to close the message or run one of its buttons. */
export interface InAppTemplateActions {
  /** A button was pressed (the first by default); also use it for a tap on the whole message. */
  action(buttonIndex?: number): void;
  dismiss(): void;
}

/**
 * Draws a message with the site's own template: a function that returns an element styled by the site's CSS. It
 * is attached to the page (not inside a shadow root), so the site's stylesheets apply to it.
 */
export type InAppTemplate = (message: InAppMessage, actions: InAppTemplateActions, theme: ResolvedInAppTheme) => HTMLElement;

export function showTemplate(message: InAppMessage, template: InAppTemplate, report: (event: InAppEvent) => void,
  theme: ResolvedInAppTheme): () => void {
  const host = document.createElement("div");
  host.setAttribute("data-pushflow", "in-app-template");
  host.setAttribute("data-template", message.template ?? "");
  let open = true;
  const close = (event?: InAppEvent) => {
    if (!open) return;
    open = false;
    if (event) report(event);
    host.remove();
  };
  const actions: InAppTemplateActions = {
    action(buttonIndex = 0) {
      const button = inAppButtons(message)[buttonIndex];
      if (button?.action === "dismiss") {
        close("dismissed");
        return;
      }
      close("clicked");
      const target = safeUrl(button?.url ?? null);
      if (target) window.location.assign(target);
    },
    dismiss: () => close("dismissed"),
  };
  host.appendChild(template(message, actions, theme));
  document.body.appendChild(host);
  report("viewed");
  return () => close();
}
