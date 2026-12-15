// Bundles the demo page (dev/demo.ts) into dev/site/demo.js. Run through `npm run demo`, which prepares the icons,
// the theme and the static files first.
import resolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import replace from "@rollup/plugin-replace";
import terser from "@rollup/plugin-terser";

export default {
  input: "dev/demo.ts",
  output: { file: "dev/site/demo.js", format: "es" },
  plugins: [
    replace({ preventAssignment: true, __TESSERA_VERSION__: JSON.stringify(process.env.TESSERA_VERSION ?? "demo") }),
    resolve(),
    typescript({ tsconfig: "./tsconfig.json", include: ["src/**/*.ts", "dev/**/*.ts"], sourceMap: false, inlineSources: false }),
    terser({ format: { comments: false } }),
  ],
};
