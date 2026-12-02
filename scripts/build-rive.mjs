// Builds nova-poshta-tracker.riv (needs `rive login`) and copies it to
// rives/compiled/, where the Vite build picks it up.
//   npm run rive:build
// The scene has no scripts, so nothing is signed, but the publish still counts
// against the workspace's monthly CLI allowance (`rive docs publishing`): run
// it once the look is settled, not to preview.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";

const PROJECT = "rives/source/nova-poshta-tracker";
const FILE = "nova-poshta-tracker.riv";

execFileSync("rive", [PROJECT, "--verify"], { stdio: "inherit" });
execFileSync("rive", [PROJECT, "--publish"], { stdio: "inherit" });

mkdirSync("rives/compiled", { recursive: true });
copyFileSync(`${PROJECT}/build/${FILE}`, `rives/compiled/${FILE}`);
console.log(`rives/compiled/${FILE} updated`);
