import { test } from "node:test";
import assert from "node:assert/strict";
import { packageScript } from "../scripts/package-target.mjs";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

test("local packaging selects an installer for the build host", () => {
  assert.equal(packageScript("linux", "x64"), "package:linux");
  assert.equal(packageScript("win32", "x64"), "package:windows");
});

test("unsupported hosts fail before building an incompatible installer", () => {
  assert.throws(() => packageScript("darwin", "x64"), /Linux and Windows/);
  assert.throws(() => packageScript("linux", "arm64"), /x64 build host/);
  assert.throws(() => packageScript("win32", "ia32"), /x64 build host/);
});

test("packaging runs from the source folder and preserves build failures", async () => {
  if (!["linux", "win32"].includes(process.platform) || process.arch !== "x64")
    return;
  const temporary = await mkdtemp(path.join(os.tmpdir(), "dashp-package-"));
  try {
    const npm = path.join(temporary, "mock npm.cjs");
    const output = path.join(temporary, "invocation.json");
    await writeFile(
      npm,
      `
      require("node:fs").writeFileSync(process.env.DASHP_PACKAGE_TEST_OUTPUT,
        JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }));
      process.exit(Number(process.env.DASHP_PACKAGE_TEST_EXIT));
    `,
    );
    const root = fileURLToPath(new URL("..", import.meta.url));
    const launch = (code: number) =>
      spawnSync(process.execPath, [path.join(root, "scripts/package.mjs")], {
        cwd: temporary,
        env: {
          ...process.env,
          npm_execpath: npm,
          DASHP_PACKAGE_TEST_OUTPUT: output,
          DASHP_PACKAGE_TEST_EXIT: String(code),
        },
        encoding: "utf8",
      });
    const success = launch(0);
    assert.equal(success.status, 0, success.stderr);
    assert.match(success.stdout, /Your installable file is in release/);
    assert.deepEqual(JSON.parse(await readFile(output, "utf8")), {
      args: ["run", packageScript()],
      cwd: path.resolve(root),
    });
    const failure = launch(17);
    assert.equal(failure.status, 17, failure.stderr);
    assert.doesNotMatch(failure.stdout, /Your installable file/);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
