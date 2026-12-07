import { build, type Plugin } from "esbuild";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Meson runs this script from its build directory and passes the input and
 * output paths with `--entry` and `--outfile`. `npm run build` passes nothing
 * and gets the defaults below.
 */
function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index === -1 ? undefined : process.argv[index + 1];
}

// Compiles `.blp` imports to UI XML with blueprint-compiler and hands the
// result to esbuild as text, the same as a `.ui` import.
const blueprint: Plugin = {
  name: "blueprint",
  setup(build) {
    build.onLoad({ filter: /\.blp$/ }, (args) => ({
      contents: execFileSync("blueprint-compiler", ["compile", args.path], {
        encoding: "utf8",
      }),
      loader: "text",
    }));
  },
};

const outfile = argValue("--outfile") ?? "dist/main.js";

const result = await build({
  entryPoints: [argValue("--entry") ?? "src/main.ts"],
  outfile,
  define: {
    __APP_ID__: JSON.stringify(
      argValue("--app-id") ?? "io.github.oscar370.Reel",
    ),
    __LOCALEDIR__: JSON.stringify(
      argValue("--localedir") ?? "/usr/share/locale",
    ),
  },
  bundle: true,
  target: "firefox128",
  format: "esm",
  external: ["gi://*", "resource://*", "gettext", "system", "cairo"],
  loader: { ".ui": "text", ".css": "text" },
  plugins: [blueprint],
  metafile: true,
});

// Tell Meson every file that went into the bundle, so it rebuilds when any of
// them changes, not only main.ts.
const depfile = argValue("--depfile");
if (depfile) {
  const inputs = Object.keys(result.metafile.inputs).map((p) =>
    path.resolve(p).replaceAll(" ", "\\ "),
  );
  writeFileSync(depfile, `${path.resolve(outfile)}: ${inputs.join(" ")}\n`);
}
