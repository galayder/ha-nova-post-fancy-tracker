// Development helper for a Home Assistant OS instance reached over SSH (the
// Terminal & SSH app, key login as root).
//
//   npm run ha:deploy   build, then copy custom_components/nova_post_fancy_tracker
//                       to /config/custom_components and restart Core
//   npm run ha:clean    remove what this script ever put there (the copied
//                       integration, the old /config/www card and its
//                       extra_module_url line) and restart Core, so the
//                       integration can be installed the way users do: HACS
//
// End users never need this: they install from HACS. The integration serves
// and loads the card itself, so nothing is written to configuration.yaml any
// more; both commands remove the line older versions of this script added.
//
//   HA_HOST      the instance's address (default 192.168.3.11, the local VM)
//   HA_SSH_KEY   private key the SSH app accepts (default ~/.ssh/homeassistant)
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

const HOST = process.env.HA_HOST ?? "192.168.3.11";
const KEY = process.env.HA_SSH_KEY ?? join(homedir(), ".ssh/homeassistant");
const URL_BASE = `http://${HOST}:8123`;
const CONFIG = "/config/configuration.yaml";
const COMPONENT = "nova_post_fancy_tracker";
const COMPONENTS_DIR = "/config/custom_components";
// What versions before 0.2.0 deployed.
const OLD_WWW = "/config/www/nova-poshta-card";
const OLD_BUNDLE = "/local/nova-poshta-card/nova-poshta-card.js";

const SSH = ["-i", KEY, "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "ConnectTimeout=5", `root@${HOST}`];
const ssh = (command, input) => execFileSync("ssh", [...SSH, command], { input, encoding: input ? undefined : "utf8" });

/**
 * configuration.yaml without the old card's `extra_module_url` entry, and
 * without the `extra_module_url:` / `frontend:` keys when that leaves them empty.
 */
export function withoutModuleUrl(config) {
  const lines = config.split("\n");
  const isOldUrl = (line) => /^\s*-\s/.test(line) && line.includes(OLD_BUNDLE);
  if (!lines.some(isOldUrl)) return config;
  const kept = lines.filter((line) => !isOldUrl(line));
  const indent = (line) => line.length - line.trimStart().length;
  // Drop a key whose block is now empty: nothing more indented follows it.
  for (const key of [/^\s+extra_module_url:\s*$/, /^frontend:\s*$/]) {
    const at = kept.findIndex((line) => key.test(line));
    if (at === -1) continue;
    const next = kept.slice(at + 1).find((line) => line.trim() && !line.trim().startsWith("#"));
    if (next === undefined || indent(next) <= indent(kept[at])) kept.splice(at, 1);
  }
  return kept.join("\n").replace(/\n{3,}/g, "\n\n");
}

async function restartAndWait() {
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

/** Removes the pre-0.2.0 card files and their configuration.yaml line. */
function removeOldCard() {
  ssh(`rm -rf ${OLD_WWW}`);
  const config = ssh(`cat ${CONFIG}`);
  const cleaned = withoutModuleUrl(config);
  if (cleaned === config) return;
  ssh(`cp ${CONFIG} ${CONFIG}.bak-nova-poshta && cat > ${CONFIG}`, cleaned);
  try {
    ssh("ha core check");
  } catch (error) {
    ssh(`cp ${CONFIG}.bak-nova-poshta ${CONFIG}`);
    throw new Error(`Home Assistant rejected the new configuration.yaml; restored the previous one.\n${error.stderr ?? error}`);
  }
  console.log(`ha: removed the old card's extra_module_url from ${CONFIG} (backup: ${CONFIG}.bak-nova-poshta)`);
}

async function main(mode) {
  removeOldCard();
  if (mode === "clean") {
    ssh(`rm -rf ${COMPONENTS_DIR}/${COMPONENT}`);
    console.log(`ha:clean: removed ${COMPONENTS_DIR}/${COMPONENT} and ${OLD_WWW}; restarting Home Assistant Core…`);
    await restartAndWait();
    console.log(`ha:clean: ready at ${URL_BASE}. Install from HACS now (see README).`);
    return;
  }
  const archive = execFileSync(
    "tar",
    ["--no-xattrs", "--exclude=__pycache__", "--exclude=.DS_Store", "-czf", "-", "-C", "custom_components", COMPONENT],
    { env: { ...process.env, COPYFILE_DISABLE: "1" }, maxBuffer: 256 * 1024 * 1024 },
  );
  ssh(`mkdir -p ${COMPONENTS_DIR} && rm -rf ${COMPONENTS_DIR}/${COMPONENT} && tar -xzf - -C ${COMPONENTS_DIR}`, archive);
  console.log("ha:deploy: integration copied; restarting Home Assistant Core…");
  await restartAndWait();
  console.log(`ha:deploy: ready at ${URL_BASE}.
  1. Settings → Devices & services → Add integration → "Nova Post Fancy Tracker" (first time only).
  2. Reload the browser, then Add card → "Nova Post Fancy Tracker", or:

       type: custom:nova-poshta-card
`);
}

// Importable for tests; runs only as a script.
if (import.meta.url === `file://${process.argv[1]}`) {
  await main(process.argv[2] === "clean" ? "clean" : "deploy");
}
