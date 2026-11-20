# Contributing

## Setup

Use the Node.js version in [`.nvmrc`](./.nvmrc), then install with Yarn (the repository pins Yarn 4 in
`.yarn/releases/`; any `yarn` on your PATH, or Corepack, runs that version):

```sh
yarn
```

## Layout

| Path                    | What                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `src/index.ts`          | The npm entry point: `createPushFlow` and its options                                      |
| `src/browser.ts`        | Entry of the drop-in bundle `pushflow.min.js`, loaded by the install snippet               |
| `src/core/`             | The platform-agnostic core: identity, persistent batching queue, retries, in-app theme rules |
| `public/pushflow-sw.js` | The Web Push service worker, copied as is to `dist/`                                       |
| `test/`                 | Vitest, against a small fake browser (`test/browser.ts`); the core's tests in `test/core/` |

The React Native SDK ([pushflow-dev/react-native-pushflow](https://github.com/pushflow-dev/react-native-pushflow))
keeps a copy of `src/core/` in its own `src/core/`: a change to the core belongs in both. The native SDKs (Android,
iOS, Flutter) follow the same rules, and their tests point at `test/core/`.

## Checks

```sh
yarn typecheck
yarn lint
yarn test
yarn build   # dist/: index.js (ES module) + declarations, pushflow.min.js (IIFE bundle), pushflow-sw.js
```

CI runs the same on every push and pull request to `main`.

## Releasing to npm

The package is `pushflow-web` on npm. It has no dependencies: the core is bundled into `dist/index.js` and its types are
in `dist/core/`.

1. Raise `version` in `package.json` and `LIBRARY.version` in `src/context.ts` (the version the SDK reports with
   its events); a test fails while they differ. Commit, then tag: `git tag v0.1.1 && git push --follow-tags`.
2. `npm login` once, as an owner of the package.
3. `yarn pack` builds, runs the tests (`prepack`) and writes `package.tgz`. Check what goes out:
   `tar -tzf package.tgz`.
4. `npm publish package.tgz --otp <code>` (the code from your authenticator; it expires in about 30 seconds, which
   is why the build happens in the previous step). Use npm here, not `yarn npm publish`: Yarn does not read the
   login that `npm login` stores.
5. The bundle that `https://api.pushflow.ir/sdk/` serves to the install snippet is a pinned copy of this package:
   raise it in the PushFlow dashboard (`apps/dashboard/package.json`) and redeploy.
