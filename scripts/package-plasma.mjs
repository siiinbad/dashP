import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { crc32 } from "node:zlib";
// Small, stored ZIP package. Node 24 supplies CRC32; no archive dependency is needed.
const root = "plasma/local.dashp.projects";
const metadata = JSON.parse(await readFile(`${root}/metadata.json`, "utf8"));
const manifest = JSON.parse(await readFile("package.json", "utf8"));
if (metadata.KPlugin.Version !== manifest.version)
  throw new Error("Plasma and application versions must match");
async function files(folder, prefix = "") {
  const result = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const name = `${prefix}${entry.name}`;
    if (entry.isDirectory())
      result.push(...(await files(path.join(folder, entry.name), `${name}/`)));
    else if (entry.isFile()) result.push(name);
  }
  return result.sort();
}
let offset = 0;
const local = [],
  central = [];
for (const filename of await files(root)) {
  const data = await readFile(path.join(root, filename)),
    name = Buffer.from(filename),
    checksum = crc32(data);
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0x800, 6);
  header.writeUInt16LE(0x21, 12);
  header.writeUInt32LE(checksum, 14);
  header.writeUInt32LE(data.length, 18);
  header.writeUInt32LE(data.length, 22);
  header.writeUInt16LE(name.length, 26);
  local.push(header, name, data);
  const directory = Buffer.alloc(46);
  directory.writeUInt32LE(0x02014b50);
  directory.writeUInt16LE(20, 4);
  directory.writeUInt16LE(20, 6);
  directory.writeUInt16LE(0x800, 8);
  directory.writeUInt16LE(0x21, 14);
  directory.writeUInt32LE(checksum, 16);
  directory.writeUInt32LE(data.length, 20);
  directory.writeUInt32LE(data.length, 24);
  directory.writeUInt16LE(name.length, 28);
  directory.writeUInt32LE(offset, 42);
  central.push(directory, name);
  offset += header.length + name.length + data.length;
}
const end = Buffer.alloc(22),
  directory = Buffer.concat(central),
  count = central.length / 2;
end.writeUInt32LE(0x06054b50);
end.writeUInt16LE(count, 8);
end.writeUInt16LE(count, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);
await mkdir("release", { recursive: true });
await writeFile(
  `release/dashP-${manifest.version}.plasmoid`,
  Buffer.concat([...local, directory, end]),
);
