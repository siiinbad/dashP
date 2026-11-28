import { build as bundle } from "esbuild";
import { build as frontend } from "vite";
import { copyFile, mkdir, readFile } from "node:fs/promises";
await mkdir("resources/licenses", { recursive: true });
for (const dependency of [
  "react",
  "react-dom",
  "gridstack",
  "lucide-react",
  "zod",
]) {
  await copyFile(
    `node_modules/${dependency}/LICENSE`,
    `resources/licenses/${dependency}-LICENSE.txt`,
  );
}
await copyFile(
  "node_modules/koffi/LICENSE.txt",
  "resources/licenses/koffi-LICENSE.txt",
);
await bundle({
  entryPoints: ["src/main/app.ts"],
  outfile: "dist/main/app.cjs",
  platform: "node",
  format: "cjs",
  bundle: true,
  external: ["electron", "koffi"],
  sourcemap: true,
});
await bundle({
  entryPoints: ["src/preload/index.ts"],
  outfile: "dist/preload/index.cjs",
  platform: "node",
  format: "cjs",
  bundle: true,
  external: ["electron"],
});
await bundle({
  entryPoints: ["src/preload/tiles.ts"],
  outfile: "dist/preload/tiles.cjs",
  platform: "node",
  format: "cjs",
  bundle: true,
  external: ["electron"],
});
const logo = await readFile("resources/icon.svg", "utf8");
await frontend({
  root: "src/renderer",
  base: "./",
  plugins: [
    {
      name: "dashp-boot-logo",
      transformIndexHtml: (html) => html.replace("<!-- dashp-logo -->", logo),
    },
  ],
  build: { outDir: "../../dist/renderer", emptyOutDir: true },
});
