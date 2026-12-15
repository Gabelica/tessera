// Writes dev/ha-defaults.css: Home Assistant's default theme variables (light and dark) for the demo page.
// Usage: node scripts/extract-ha-defaults.mjs <home-assistant/frontend checkout> <release>
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [checkout, release] = process.argv.slice(2);
if (!checkout || !release) {
  console.error("usage: node scripts/extract-ha-defaults.mjs <frontend checkout> <release>");
  process.exit(1);
}

const themeDir = join(checkout, "src/resources/theme");
const light = new Map();
const dark = new Map();

for (const file of walk(themeDir).filter((f) => f.endsWith(".globals.ts"))) {
  const source = readFileSync(file, "utf8");
  // Each `export const <name> = css`...`` block; names starting with "dark" hold the dark mode values.
  for (const m of source.matchAll(/export const (\w+) = css`([\s\S]*?)`;/g)) {
    const target = /^dark/i.test(m[1]) ? dark : light;
    for (const [name, value] of declarations(m[2])) if (!target.has(name)) target.set(name, value);
  }
}

const block = (selector, vars) => `${selector} {\n${[...vars].map(([n, v]) => `  --${n}: ${v};`).join("\n")}\n}\n`;
writeFileSync(
  new URL("../dev/ha-defaults.css", import.meta.url),
  `/* Home Assistant frontend ${release}: default theme variables, extracted by scripts/extract-ha-defaults.mjs.\n` +
    ` * From https://github.com/home-assistant/frontend (Apache License 2.0). Used only by the demo page. */\n` +
    block(":root", light) +
    block(":root.dark", dark),
);
console.log(`ha-defaults.css: ${light.size} light, ${dark.size} dark variables`);

/** The `--name: value;` declarations at the top level of a CSS block, without template interpolations. */
function declarations(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  for (const m of text.matchAll(/--([a-z0-9-]+)\s*:\s*([^;{}]+);/gi)) {
    const value = m[2].replace(/\s+/g, " ").trim();
    if (!value.includes("${")) out.push([m[1], value]);
  }
  return out;
}

/** Every file under a directory. */
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}
