export function packageScript(
  platform = process.platform,
  arch = process.arch,
) {
  if (platform !== "linux" && platform !== "win32")
    throw new Error("dashP packaging supports Linux and Windows build hosts.");
  if (arch !== "x64")
    throw new Error("dashP installers currently require an x64 build host.");
  return platform === "win32" ? "package:windows" : "package:linux";
}
