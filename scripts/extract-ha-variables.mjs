// Writes scripts/ha-variables.txt: every CSS variable name in an HA frontend checkout's src/.
// Usage: node scripts/extract-ha-variables.mjs <path to home-assistant/frontend checkout> <release tag>
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [root, release] = process.argv.slice(2);
if (!root || !release) {
  console.error("usage: node scripts/extract-ha-variables.mjs <frontend checkout> <release tag>");
  process.exit(1);
}
const names = new Set();
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(ts|js)$/.test(name)) for (const m of readFileSync(path, "utf8").matchAll(/--([a-z][a-z0-9_-]*[a-z0-9])/g)) names.add(m[1]);
  }
};
walk(join(root, "src"));
const header = [
  `# CSS variables in the Home Assistant frontend release ${release}.`,
  "# Refresh with: node scripts/extract-ha-variables.mjs <frontend checkout> <release>",
];
writeFileSync("scripts/ha-variables.txt", [...header, ...[...names].sort()].join("\n") + "\n");
console.log(`${names.size} variables from ${release}`);
