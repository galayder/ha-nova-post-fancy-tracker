// Fails when package.json and the integration's manifest.json disagree on the
// version: Home Assistant and HACS read the manifest, the card logs package.json.
import { readFileSync } from "node:fs";

const read = (path) => JSON.parse(readFileSync(path, "utf8")).version;
const pkg = read("package.json");
const manifest = read("custom_components/nova_post_fancy_tracker/manifest.json");
if (pkg !== manifest) {
  console.error(`Version mismatch: package.json ${pkg}, manifest.json ${manifest}`);
  process.exit(1);
}
