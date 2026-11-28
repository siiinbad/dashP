import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
const execute = promisify(execFile);
const GROUP = "dashp-desktop-tiles-v1";
export const manualKdeSteps =
  "Open System Settings > Window Management > Window Rules. Match window class dashP-tile and title starting dashP-tile. Force Keep below, Skip taskbar, Skip pager, Skip switcher, No titlebar and frame, and All desktops to Yes; Accept focus to No. Do not set position or size. Enable Accept focus while editing tiles.";
export function kdeRuleValues(editing) {
  return {
    Description: "dashP desktop tiles",
    wmclass: "dashp-tile",
    wmclassmatch: 1,
    wmclasscomplete: false,
    title: "^dashP-tile(?:[: -]|$)",
    titlematch: 3,
    below: true,
    belowrule: 2,
    skiptaskbar: true,
    skiptaskbarrule: 2,
    skippager: true,
    skippagerrule: 2,
    skipswitcher: true,
    skipswitcherrule: 2,
    noborder: true,
    noborderrule: 2,
    acceptfocus: editing,
    acceptfocusrule: 2,
    desktop: -1,
    desktoprule: 2,
    desktops: "",
    desktopsrule: 2,
  };
}
/** @param {(command: string, args: string[], options: {timeout: number}) => Promise<unknown>} [run] */
export async function configureKde(configDir, editing, run = execute) {
  await mkdir(configDir, { recursive: true });
  const file = path.join(configDir, "kwinrulesrc");
  let original = "";
  try {
    original = await readFile(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const sections = {};
  let section = "";
  for (const line of original.split(/\r?\n/)) {
    const header = /^\[([^\]]+)\]$/.exec(line);
    if (header) {
      section = header[1];
      sections[section] ??= {};
    } else {
      const pair = /^([^=#]+)=(.*)$/.exec(line);
      if (pair && sections[section]) sections[section][pair[1]] = pair[2];
    }
  }
  let writer;
  for (const command of ["kwriteconfig6", "kwriteconfig5"]) {
    try {
      await run(command, ["--help"], { timeout: 3000 });
      writer = command;
      break;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  if (!writer)
    throw new Error(`kwriteconfig6/5 was not found. ${manualKdeSteps}`);
  const values = kdeRuleValues(editing);
  const write = async (group, key, value) => {
    await run(
      writer,
      [
        "--file",
        file,
        "--group",
        group,
        "--key",
        key,
        ...(typeof value === "boolean" ? ["--type", "bool"] : []),
        "--",
        String(value),
      ],
      { timeout: 3000 },
    );
  };
  if (!sections[GROUP]) {
    if (original) await copyFile(file, `${file}.dashp-backup-${Date.now()}`);
    for (const [key, value] of Object.entries(values))
      await write(GROUP, key, value);
  } else {
    // Preserve the user's other rules and edits; only toggle our focus policy.
    await write(GROUP, "acceptfocus", editing);
    await write(GROUP, "acceptfocusrule", 2);
  }
  // Repair a registration interrupted after the group was first created.
  const general = sections.General ?? {};
  const prior = (
    general.Order ||
    general.rules ||
    Object.keys(sections)
      .filter((key) => key !== "General" && !key.startsWith("$"))
      .join(",")
  )
    .split(",")
    .filter(Boolean);
  if (!(general.Order || general.rules || "").split(",").includes(GROUP)) {
    const order = [GROUP, ...prior.filter((id) => id !== GROUP)].join(",");
    await write("General", "rules", order);
    await write("General", "Order", order);
    await write("General", "count", order.split(",").length);
  }
  let last;
  for (const command of [
    "qdbus6",
    "qdbus",
    "qdbus-qt6",
    "/usr/lib64/qt6/bin/qdbus",
  ]) {
    try {
      await run(command, ["org.kde.KWin", "/KWin", "reconfigure"], {
        timeout: 4000,
      });
      return;
    } catch (error) {
      last = error;
    }
  }
  throw new Error(
    `The dashP rule was saved, but KWin could not reload it: ${last?.message}. ${manualKdeSteps}`,
  );
}
