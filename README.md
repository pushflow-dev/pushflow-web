# pushflow-web

The [PushFlow](https://pushflow.ir) SDK for websites: page views, events, user identity, in-site messages and Web
Push. No dependencies, TypeScript types included.

Full documentation (in Persian): [pushflow.ir/docs/web](https://pushflow.ir/docs/web/)

## Install

```bash
npm install pushflow-web
# or
yarn add pushflow-web
# or
pnpm add pushflow-web
```

```ts
import { createPushFlow } from "pushflow-web";

export const pushflow = createPushFlow({
  apiKey: "pf_pk_...", // the workspace's public key: Settings → SDK in the dashboard
});

pushflow.page(); // the first page view; later navigations (history API) are tracked automatically
```

Create it once, in a module every page loads. During server-side rendering (Next.js, Nuxt, ...) `createPushFlow`
returns an instance that does nothing, so creating it at module level is safe there too.

No bundler? Paste the snippet from the dashboard (Settings → SDK) into your pages instead. It loads the same SDK
asynchronously (about 7 KB gzipped) and queues calls made before it arrives. This package also contains that bundle,
`dist/pushflow.min.js`, if you prefer to host it yourself.

## Events and identity

```ts
pushflow.track("add_to_cart", { sku: "A1", price: 125000 });
pushflow.page({ category: "shoes" }); // a page view with extra properties

// At sign-up and login, and whenever the user's traits change:
pushflow.identify("user-42", { email: "sara@example.com", firstName: "سارا", plan: "gold" });
pushflow.identify(null, { newsletter: true }); // traits only, same user

pushflow.reset(); // at logout: a new anonymous id, and this browser stops receiving the user's pushes
```

With identity verification on, pass the HMAC your server computes: `pushflow.identify(user.id, traits, { userHash })`.

| Method                                     | Does                                                               |
| ------------------------------------------ | ------------------------------------------------------------------ |
| `page(properties?)`                        | Records a page view and checks for in-site messages                |
| `track(event, properties?)`                | Records an event                                                   |
| `identify(userId, traits?, { userHash }?)` | Identifies the user and/or updates traits (`userId` may be `null`) |
| `reset()`                                  | Forgets the user at logout                                         |
| `subscribeToPush()`                        | Asks for notification permission and registers for Web Push        |
| `flush()`                                  | Sends queued events now                                            |
| `getAnonymousId()`                         | This browser's anonymous id                                        |

## Options

| Option                     | Default                   |                                                                              |
| -------------------------- | ------------------------- | ---------------------------------------------------------------------------- |
| `apiKey`                   | required                  | Public key of the workspace (`pf_pk_...`)                                    |
| `apiUrl`                   | `https://api.pushflow.ir` | Backend origin                                                               |
| `autoPageViews`            | `true`                    | Record page views on single-page-app navigation (history API)                |
| `inApp`                    | `true`                    | `false` to turn in-site messages off, or `{ theme, inheritFont, templates }` |
| `serviceWorkerPath`        | `/pushflow-sw.js`         | Path of the Web Push service worker on your site                             |
| `anonymousIdCookie`        | off                       | Also keep the anonymous id in a first-party cookie of this name              |
| `flushAt`, `flushInterval` | `20`, `5000` (ms)         | Batching                                                                     |

`anonymousIdCookie: "pushflow_aid"` keeps the browser's anonymous id in a first-party cookie too (path `/`, one year,
`SameSite=Lax`), updated at logout and when another user logs in. Your server can then send events through the server
API with that `anonymousId` (orders, sign-ups) and they land on this visitor's profile.

## In-site messages

Messages use the workspace theme from the dashboard (Settings → پیام درون‌برنامه‌ای). Match your site more
closely, or draw some messages entirely with your own markup and CSS:

```ts
createPushFlow({
  apiKey: "pf_pk_...",
  inApp: {
    theme: { radius: 8, light: { accent: "#d9480f" } }, // over the workspace theme; a campaign's style overrides it
    inheritFont: true, // use the page's font
    templates: {
      // Registered in the dashboard with the same key; only these messages use it.
      "promo-card": (message, actions, theme) => {
        const card = document.createElement("div");
        card.className = "my-promo"; // your stylesheet applies: it is not in a shadow root
        card.textContent = String(message.fields?.headline ?? message.title);
        card.addEventListener("click", () => actions.action(0));
        return card;
      },
    },
  },
});
```

Build template elements with `textContent`, not `innerHTML`: field values are personalized with user data.

## Web Push

1. Create VAPID keys in the dashboard (Settings → Channels → Web Push).
2. Serve the service worker from the root of your site: browsers only accept same-origin service workers. Copy
   `node_modules/pushflow-web/dist/pushflow-sw.js` to your static files (for example `public/pushflow-sw.js`), and again
   after updating the package. If your site already has a root service worker, load ours from it with
   `importScripts("/pushflow-sw.js")` and set `serviceWorkerPath` to yours.
3. Call `pushflow.subscribeToPush()` from a user gesture (a "Notify me" button). It resolves to `"subscribed"`,
   `"denied"`, `"unsupported"` (the browser has no Web Push) or `"unavailable"` (Web Push is not configured, or
   the subscription failed).

Web Push needs HTTPS (`localhost` works for development).

## Behaviour

- Each browser gets a random anonymous id (localStorage). Events before login are attributed to the user after
  `identify`.
- `reset()` (logout) gives the browser a new anonymous id. If it has a push subscription, the SDK sends it again
  with that id (no permission prompt), so the previous user's notifications stop reaching a shared browser and an
  in-site message shown to them is removed. `identify` with a different user than the stored one resets first.
- Messages are sent in batches; failed sends are retried with exponential backoff and survive page reloads.
  On page hide the queue is flushed with `navigator.sendBeacon`.
- In-site messages are fetched on page views (at most every 30 s) and rendered in a closed Shadow DOM; their
  text is never interpreted as HTML.
- Requests never carry cookies; the public key only allows sending data about the current visitor.

## Contributing

Bug reports and pull requests: [github.com/pushflow-dev/pushflow-web](https://github.com/pushflow-dev/pushflow-web). Building,
testing and releasing: [CONTRIBUTING.md](https://github.com/pushflow-dev/pushflow-web/blob/main/CONTRIBUTING.md).

## License

MIT
