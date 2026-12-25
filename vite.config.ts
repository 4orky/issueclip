import { resolve } from "node:path";
import { defineConfig, build, type Plugin } from "vite";

/**
 * MV3 content scripts cannot be ES modules, so the content script is bundled
 * separately as a single IIFE (dist/content.js) after the popup build.
 * The popup is emitted at dist/src/popup/index.html, matching manifest.json.
 * The offline demo playground is emitted at dist/demo/index.html.
 * public/manifest.json is copied to dist/manifest.json by Vite.
 */
function contentScriptBundle(): Plugin {
  return {
    name: "issueclip-content-script",
    apply: "build",
    async closeBundle() {
      await build({
        configFile: false,
        publicDir: false,
        logLevel: "warn",
        build: {
          outDir: "dist",
          emptyOutDir: false,
          lib: {
            entry: resolve(import.meta.dirname, "src/content/index.ts"),
            name: "IssueClipContent",
            formats: ["iife"],
            fileName: () => "content.js",
          },
        },
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [contentScriptBundle()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        popup: resolve(import.meta.dirname, "src/popup/index.html"),
        demo: resolve(import.meta.dirname, "demo/index.html"),
      },
    },
  },
});
