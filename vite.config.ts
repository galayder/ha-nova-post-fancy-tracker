import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const require = createRequire(import.meta.url);

/**
 * Runtime files copied next to the bundle, so the integration serves them
 * itself (see src/assets.ts): the Rive engine (.wasm) and the card's .riv.
 */
const ASSET_FILES: Record<string, string> = {
  "rive.wasm": require.resolve("@rive-app/webgl2/rive.wasm"),
  "rive_fallback.wasm": require.resolve("@rive-app/webgl2/rive_fallback.wasm"),
  "nova-poshta-tracker.riv": resolve(import.meta.dirname, "rives/compiled/nova-poshta-tracker.riv"),
};

/** Short content hash per file, used as the `?v=` cache-buster (src/assets.ts). */
function assetHashes(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(ASSET_FILES).map(([name, source]) => [
      name,
      createHash("sha256").update(readFileSync(source)).digest("hex").slice(0, 10),
    ]),
  );
}

function riveAssets(): Plugin {
  return {
    name: "rive-assets",
    buildStart() {
      for (const source of Object.values(ASSET_FILES)) this.addWatchFile(source);
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(ASSET_FILES)) {
        this.emitFile({ type: "asset", fileName, source: readFileSync(source) });
      }
    },
  };
}

export default defineConfig({
  define: { __ASSET_HASHES__: JSON.stringify(assetHashes()) },
  plugins: [riveAssets()],
  build: {
    outDir: "custom_components/nova_post_fancy_tracker/frontend",
    emptyOutDir: true,
    sourcemap: false,
    target: "es2022",
    lib: {
      entry: resolve(import.meta.dirname, "src/index.ts"),
      formats: ["es"],
      fileName: () => "nova-poshta-card.js",
    },
    rolldownOptions: {
      // Home Assistant loads one file, so bundle everything (lit, rive) into it.
      external: [],
      output: {
        codeSplitting: false,
      },
    },
  },
});
