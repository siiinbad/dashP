import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  copyFile,
  rm,
  access,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Use Fedora's native package builder; no Ruby/FPM download is required.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
  await readFile(path.join(root, "package.json"), "utf8"),
);
if (process.platform !== "linux" || process.arch !== "x64")
  throw new Error("The RPM target currently requires a Linux x64 build host");
if (!/^\d+\.\d+\.\d+$/.test(manifest.version))
  throw new Error("RPM packaging requires a stable three-part version");
const distribution = path.join(root, "release/linux-unpacked");
await access(path.join(distribution, "dashp"));
const rpmbuild = process.env.DASHP_RPMBUILD || "rpmbuild";
const temporary = await mkdtemp(path.join(os.tmpdir(), "dashp-rpmbuild-"));
const quote = (value) =>
  "'" + value.replace(/'/g, "'\\''").replace(/%/g, "%%") + "'";
const desktop = path.join(temporary, "dashp.desktop");
await writeFile(
  desktop,
  `[Desktop Entry]\nType=Application\nName=dashP\nComment=An offline personal project dashboard\nExec=/opt/dashP/dashp %U\nIcon=dashp\nTerminal=false\nCategories=Development;\nStartupWMClass=dashp\nStartupNotify=true\n`,
);
const spec = path.join(temporary, "dashp.spec");
await writeFile(
  spec,
  `
%global debug_package %{nil}
%global __os_install_post %{nil}
%global _build_id_links none
%global _binary_payload w6.zstdio
Name: dashp
Version: ${manifest.version}
Release: 1
Summary: Offline project dashboard with desktop widgets
License: MIT
URL: file:///opt/dashP/resources/README.md
Vendor: dashP
Packager: dashP
BuildArch: x86_64
AutoReqProv: no
Requires: gtk3
Requires: libnotify
Requires: nss
Requires: libXScrnSaver
Requires: libXtst
Requires: xdg-utils
Requires: at-spi2-core
Requires: libuuid

%description
dashP tracks software projects and manually recorded tasks entirely offline.
Includes the native Plasma desktop widget. Node.js and npm are not required.

%prep
%build
%install
mkdir -p "%{buildroot}/opt/dashP" "%{buildroot}/usr/bin" "%{buildroot}/usr/share/applications" "%{buildroot}/usr/share/icons/hicolor/512x512/apps"
cp -a ${quote(distribution)}/. "%{buildroot}/opt/dashP/"
chmod 0755 "%{buildroot}/opt/dashP/dashp" "%{buildroot}/opt/dashP/chrome-sandbox"
ln -s /opt/dashP/dashp "%{buildroot}/usr/bin/dashp"
install -m 0644 ${quote(desktop)} "%{buildroot}/usr/share/applications/dashp.desktop"
install -m 0644 ${quote(path.join(root, "resources/icon.png"))} "%{buildroot}/usr/share/icons/hicolor/512x512/apps/dashp.png"

%files
%defattr(-,root,root,-)
/opt/dashP
/usr/bin/dashp
/usr/share/applications/dashp.desktop
/usr/share/icons/hicolor/512x512/apps/dashp.png
`,
);
try {
  const options = [
    "--define",
    `_topdir ${temporary}`,
    "--define",
    `_tmppath ${temporary}`,
    "--define",
    "_buildhost localhost",
  ];
  // A locally extracted rpm-build RPM can reuse the host's matching libraries.
  if (path.isAbsolute(rpmbuild)) {
    const checker = path.resolve(
      path.dirname(rpmbuild),
      "../lib/rpm/check-files",
    );
    if (existsSync(checker))
      options.push("--define", `__check_files ${checker}`);
  }
  await new Promise((resolve, reject) => {
    const child = spawn(rpmbuild, [...options, "-bb", spec], {
      stdio: "inherit",
    });
    child.on("error", (error) =>
      reject(
        new Error(
          `Install rpm-build on Fedora (or rpm on Debian/Ubuntu) to build this target. ${error.message}`,
        ),
      ),
    );
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`rpmbuild exited with ${code}`)),
    );
  });
  const artifact = path.join(
    root,
    `release/dashp-${manifest.version}.x86_64.rpm`,
  );
  await copyFile(
    path.join(temporary, `RPMS/x86_64/dashp-${manifest.version}-1.x86_64.rpm`),
    artifact,
  );
  console.log(`Built ${artifact}`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
