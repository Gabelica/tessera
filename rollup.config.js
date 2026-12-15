import resolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import replace from "@rollup/plugin-replace";
import terser from "@rollup/plugin-terser";

// The release workflow passes the version from the git tag; local builds say "dev".
const version = process.env.TESSERA_VERSION ?? "dev";

export default {
  input: "src/tessera.ts",
  output: { file: "dist/tessera.js", format: "es", sourcemap: true },
  plugins: [
    replace({ preventAssignment: true, __TESSERA_VERSION__: JSON.stringify(version) }),
    resolve(),
    typescript({ tsconfig: "./tsconfig.json", include: ["src/**/*.ts"], sourceMap: true }),
    terser({ format: { comments: false } }),
  ],
};
