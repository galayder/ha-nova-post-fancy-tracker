// Shows the current build in a Home Assistant OS instance, reached over SSH
// (the Terminal & SSH app, key login as root).
// Run with: npm run ha:deploy
//
// The build is copied to /config/www/nova-poshta-card and loaded on every
// dashboard through `frontend: extra_module_url` in configuration.yaml, so no
// dashboard resource has to be added by hand.
//
// Home Assistant serves /local files with a month-long cache, so a rebuilt
// bundle under the same URL is not fetched again. This stamps the bundle's
// content hash into the URL it is loaded from, and restarts Core when that
// changed (the URL lives in configuration.yaml).
//
//   HA_HOST      the instance's address (default 192.168.3.11, the local VM)
//   HA_SSH_KEY   private key the SSH app accepts (default ~/.ssh/homeassistant)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const HOST = process.env.HA_HOST ?? "192.168.3.11";
const KEY = process.env.HA_SSH_KEY ?? join(homedir(), ".ssh/homeassistant");
const URL_BASE = `http://${HOST}:8123`;
const CONFIG = "/config/configuration.yaml";
const WWW = "/config/www/nova-poshta-card";
const BUNDLE = "/local/nova-poshta-card/nova-poshta-card.js";

const SSH = ["-i", KEY, "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "ConnectTimeout=5", `root@${HOST}`];
const ssh = (command, input) => execFileSync("ssh", [...SSH, command], { input, encoding: input ? undefined : "utf8" });

/** configuration.yaml with the bundle's URL in `frontend: extra_module_url`. */
function withModuleUrl(config, url) {
  const existing = new RegExp(`${BUNDLE.replaceAll(".", "\\.")}(\\?v=[0-9a-f]+)?`);
  if (existing.test(config)) return config.replace(existing, url);
  if (/^  extra_module_url:[ \t]*$/m.test(config)) return config.replace(/^  extra_module_url:[ \t]*$/m, `$&\n    - ${url}`);
  if (/^frontend:[ \t]*$/m.test(config)) return config.replace(/^frontend:[ \t]*$/m, `$&\n  extra_module_url:\n    - ${url}`);
  if (/^frontend:/m.test(config)) throw new Error(`${CONFIG} has a one-line "frontend:" entry; add extra_module_url to it by hand`);
  return `${config.trimEnd()}\n\nfrontend:\n  extra_module_url:\n    - ${url}\n`;
}

const archive = execFileSync("tar", ["--no-xattrs", "--exclude=*.map", "--exclude=.DS_Store", "-czf", "-", "-C", "dist", "."], {
  env: { ...process.env, COPYFILE_DISABLE: "1" },
  maxBuffer: 256 * 1024 * 1024,
});
ssh(`mkdir -p ${WWW} && tar -xzf - -C ${WWW}`, archive);

const hash = createHash("sha256").update(readFileSync("dist/nova-poshta-card.js")).digest("hex").slice(0, 10);
const config = ssh(`cat ${CONFIG}`);
const stamped = withModuleUrl(config, `${BUNDLE}?v=${hash}`);

if (stamped === config) {
  console.log(`ha:deploy: ${HOST} already loads this build (${hash})`);
} else {
  ssh(`cp ${CONFIG} ${CONFIG}.bak-nova-poshta && cat > ${CONFIG}`, stamped);
  try {
    ssh("ha core check");
  } catch (error) {
    ssh(`cp ${CONFIG}.bak-nova-poshta ${CONFIG}`);
    throw new Error(`Home Assistant rejected the new configuration.yaml; restored the previous one.\n${error.stderr ?? error}`);
  }
  console.log(`ha:deploy: build ${hash}; restarting Home Assistant Core…`);
  ssh("ha core restart");
  const deadline = Date.now() + 180_000;
  for (;;) {
    try {
      // Up once the frontend answers (a redirect to onboarding or login counts).
      const res = await fetch(URL_BASE, { redirect: "manual" });
      if (res.status < 500) break;
    } catch {
      // Not listening yet.
    }
    if (Date.now() > deadline) throw new Error(`Home Assistant at ${HOST} did not come back within three minutes`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

console.log(`ha:deploy: ready at ${URL_BASE}. Reload the dashboard, then Add card → "Nova Poshta Tracker", or:

  type: custom:nova-poshta-card
  entity: sensor.nova_poshta_parcel
  name: My parcel
`);
