// Checks themes/tessera.yaml against the code and against the HA frontend release Tessera targets.
// It fails when
// 1. a variable the theme sets is not used by that HA frontend, is no rgb- variant of one, is no known
//    adapter variable of another card, and is not one of Tessera's own;
// 2. a --tessera-* variable the source reads by its full name is not set by the theme.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

/** Tessera's own theme variables. Adding one needs a reason: HA has nothing for it. */
const TESSERA_VARIABLES = ["tessera-tint-strength", "tessera-glow"];

/** Prefixes of other cards' variables the theme sets on purpose (adapter blocks). */
const ADAPTER_PREFIXES = ["bubble-", "mush-", "mini-media-player-", "mcg-", "weather-forecast-card-"];

const haVariables = new Set(
  readFileSync("scripts/ha-variables.txt", "utf8").split("\n").filter((l) => l && !l.startsWith("#")),
);

const themes = parse(readFileSync("themes/tessera.yaml", "utf8"));
const theme = themes.Tessera;
if (!theme) fail(["themes/tessera.yaml has no theme named Tessera"]);

const keys = new Set();
for (const [k, v] of Object.entries(theme)) {
  if (k === "modes") for (const mode of Object.values(v ?? {})) for (const mk of Object.keys(mode ?? {})) keys.add(mk);
  else keys.add(k);
}

const errors = [];
for (const key of keys) {
  const base = key.startsWith("rgb-") ? key.slice(4) : key;
  const known =
    haVariables.has(key) ||
    haVariables.has(base) ||
    TESSERA_VARIABLES.includes(key) ||
    ADAPTER_PREFIXES.some((p) => key.startsWith(p));
  if (!known) errors.push(`theme sets "${key}", which the HA frontend does not use and Tessera does not define`);
}
for (const own of TESSERA_VARIABLES) if (!keys.has(own)) errors.push(`theme does not set Tessera's own "${own}"`);

for (const file of walk("src")) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/--tessera-([a-z][a-z0-9-]*[a-z0-9])(?![a-z0-9-]*\$)/g)) {
    const name = `tessera-${m[1]}`;
    if (!keys.has(name)) errors.push(`${file} reads "--${name}", which themes/tessera.yaml does not set`);
  }
}

if (errors.length) fail(errors);
console.log(`theme ok: ${keys.size} variables`);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith(".ts") ? [path] : [];
  });
}

function fail(lines) {
  for (const line of lines) console.error(`theme check: ${line}`);
  process.exit(1);
}
