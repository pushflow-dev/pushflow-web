import { defineConfig } from "vite";

// Two builds into dist/, run one after the other by `yarn build`:
// - `vite build`: the drop-in bundle loaded by the install snippet (pushflow.min.js, one self-contained IIFE), plus the
//   service worker copied from public/;
// - `vite build --mode esm`: the ES module of the npm package (index.js) for bundlers, src/core included, left
//   unminified (the app's bundler minifies it). tsc then writes the declarations (dist/core/ for the core's types).
export default defineConfig(({ mode }) =>
  mode === "esm"
    ? {
        publicDir: false,
        build: {
          outDir: "dist",
          emptyOutDir: false,
          target: "es2019",
          minify: false,
          lib: { entry: "src/index.ts", formats: ["es"], fileName: () => "index.js" },
        },
      }
    : {
        build: {
          outDir: "dist",
          emptyOutDir: true,
          target: "es2019",
          lib: {
            entry: "src/browser.ts",
            name: "PushFlowSDK",
            formats: ["iife"],
            fileName: () => "pushflow.min.js",
          },
        },
      },
);
