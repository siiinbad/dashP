import { readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import type { ScanResult } from "../../shared/types";

export function detectStack(
  files: string[],
  contents: Record<string, string> = {},
): string | null {
  const names = new Set(files);
  if (names.has("pubspec.yaml")) return "Flutter";
  if (names.has("Cargo.toml")) return "Rust";
  if (names.has("go.mod")) return "Go";
  if (files.some((f) => /\.(csproj|sln)$/i.test(f))) return ".NET";
  if (
    names.has("pom.xml") ||
    names.has("build.gradle") ||
    names.has("build.gradle.kts")
  )
    return "Java";
  if (names.has("composer.json")) return "PHP";
  if (
    names.has("manage.py") ||
    /\bdjango\b/i.test(
      `${contents["requirements.txt"] ?? ""} ${contents["pyproject.toml"] ?? ""}`,
    )
  )
    return "Django";
  if (names.has("package.json")) return "Node";
  if (names.has("pyproject.toml") || names.has("requirements.txt"))
    return "Python";
  if (names.has(".git")) return "Other";
  return null;
}
export async function discover(folder: string): Promise<ScanResult> {
  const root = await realpath(folder);
  const entries = await readdir(root, { withFileTypes: true });
  const result: ScanResult = { projects: [], warnings: [], complete: true };
  // Sequential, shallow reads keep filesystem pressure low on modest laptops.
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const projectPath = path.join(root, entry.name);
    try {
      const children = await readdir(projectPath, { withFileTypes: true });
      const files = children
        .filter((e) => e.isFile() || (e.name === ".git" && e.isDirectory()))
        .map((e) => e.name);
      const contents: Record<string, string> = {};
      for (const name of ["requirements.txt", "pyproject.toml"])
        if (files.includes(name)) {
          // Only read small marker files. A giant/unreadable marker still identifies Python.
          try {
            if ((await stat(path.join(projectPath, name))).size <= 256000)
              contents[name] = await readFile(
                path.join(projectPath, name),
                "utf8",
              );
          } catch {
            result.warnings.push(
              `Could not read ${entry.name}/${name}. The project is still listed using its available markers.`,
            );
          }
        }
      const stack = detectStack(files, contents);
      if (stack)
        result.projects.push({
          name: entry.name,
          folder_path: projectPath,
          stack,
          relative_folder: entry.name,
        });
    } catch {
      result.complete = false;
      result.warnings.push(
        `Could not read ${entry.name}. Existing missing flags were left unchanged.`,
      );
    }
  }
  result.projects.sort((a, b) => a.name.localeCompare(b.name));
  return result;
}
