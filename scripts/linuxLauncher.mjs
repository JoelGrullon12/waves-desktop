// electron-builder afterPack hook (Linux only): puts a launcher script in front
// of the app binary so Waves always starts with the Chromium flags it needs on
// Linux, however it is opened.
//
// WHY (verified 2026-11-28 on Bazzite): opening the AppImage file directly
// (file manager, terminal, or electron-updater's relaunch after an update)
// gives Electron no flags. electron-builder's AppRun only adds --no-sandbox
// when user namespaces are missing, and `linux.executableArgs` only reaches
// the .desktop entry. Without --no-sandbox the zygote dies before any app code
// runs ("Zygote process exited prematurely", SIGTRAP), so the app can not add
// the flags itself. See "Linux launch runbook" in AGENTS.md for why each one
// is needed.
//
// The real binary becomes `<executable>.bin`; `<executable>` is now this
// script. AppRun, the .deb's /usr/bin link and the .desktop entries all start
// `<executable>`, so they all go through it. Chromium's own child processes
// start through /proc/self/exe, which is still the real binary.
import { chmod, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Keep in step with scripts/runElectron.mjs (development).
const LINUX_LAUNCH_FLAGS = ["--no-sandbox", "--in-process-gpu", "--no-zygote"];
const ELF_MAGIC = Buffer.from([0x7f, 0x45, 0x4c, 0x46]);

function launcherScript(binaryName) {
  return `#!/bin/sh
# Waves launcher: starts the app with the Chromium flags it needs on Linux.
# Written at packaging by scripts/linuxLauncher.mjs; the app is ${binaryName}.
here="$(dirname "$(readlink -f "$0")")"
exec "$here/${binaryName}" ${LINUX_LAUNCH_FLAGS.join(" ")} "$@"
`;
}

export default async function addLinuxLauncher(context) {
  if (context.electronPlatformName !== "linux") return;
  const executableName = context.packager.executableName;
  const executablePath = join(context.appOutDir, executableName);
  const binaryName = `${executableName}.bin`;

  // A repeated hook on the same folder must not wrap the script itself.
  const header = (await readFile(executablePath)).subarray(0, ELF_MAGIC.length);
  if (!header.equals(ELF_MAGIC)) return;

  await rename(executablePath, join(context.appOutDir, binaryName));
  await writeFile(executablePath, launcherScript(binaryName));
  await chmod(executablePath, 0o755);
  console.log(`  • linux launcher  ${executableName} → ${binaryName} ${LINUX_LAUNCH_FLAGS.join(" ")}`);
}
