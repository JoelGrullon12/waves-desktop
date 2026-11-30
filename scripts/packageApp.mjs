// Packages the app for one platform: `node scripts/packageApp.mjs <linux|win> [--publish]`.
//
// With --publish (npm run release:<linux|win>) the result is also uploaded to
// the DRAFT GitHub release of tag v<version> (see `publish` in
// electron-builder.yml); both machines upload to the same draft and the
// developer publishes it by hand. GH_TOKEN is the developer's token with write
// access to the repo: it is only read from the environment here and is never
// packaged. A release is refused unless the tracked files are committed and
// HEAD carries the version's tag, on this machine and on GitHub.
//
// electron-builder is pointed at a folder holding the Castlabs Electron build
// (`electronDist`), because that fork is not on the standard Electron release
// server. The folder npm installs (node_modules/electron/dist) only has the
// build of the machine doing the install, so packaging for Windows from Linux
// used to hand electron-builder a Linux binary and fail when it looked for
// electron.exe. This script downloads the build of the TARGET platform into
// its own cache folder and packages from there, so either platform can be
// packaged from either machine.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TARGETS = {
  linux: { electronPlatform: "linux", builderFlag: "--linux", executable: "electron" },
  win: { electronPlatform: "win32", builderFlag: "--win", executable: "electron.exe" },
};
const CASTLABS_MIRROR = "https://github.com/castlabs/electron-releases/releases/download/";

const target = TARGETS[process.argv[2]];
const extraArguments = process.argv.slice(3);
const isPublishing = extraArguments.includes("--publish");
if (!target || extraArguments.some((argument) => argument !== "--publish")) {
  console.error("Usage: node scripts/packageApp.mjs <linux|win> [--publish]");
  process.exit(1);
}

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function refuseRelease(reason) {
  console.error(`Release refused: ${reason}`);
  process.exit(1);
}

function gitOutput(args) {
  const result = spawnSync("git", args, { cwd: projectRoot, encoding: "utf8" });
  if (result.status !== 0) refuseRelease(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

// The value electron.vite.config.ts compiles in: the shell wins over .env.
function googleClientSecretForBuild() {
  if (process.env.WAVES_GOOGLE_CLIENT_SECRET?.trim()) return process.env.WAVES_GOOGLE_CLIENT_SECRET.trim();
  const envFile = join(projectRoot, ".env");
  if (!existsSync(envFile)) return "";
  const line = readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .find((entry) => entry.trim().startsWith("WAVES_GOOGLE_CLIENT_SECRET="));
  return line ? line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "") : "";
}

// Everything a published release must satisfy, checked before any packaging.
function checkReleaseRequirements() {
  if (!process.env.GH_TOKEN) {
    refuseRelease(
      "GH_TOKEN is not set. Export a GitHub token with write access to the repo's releases " +
        "for this command only (it is never stored in the app).",
    );
  }
  if (target.electronPlatform === "win32") {
    if (process.platform !== "win32") {
      refuseRelease("the Windows release is made on Windows (nsis installer + VMP signature).");
    }
    if (process.env.WAVES_SKIP_VMP === "1") {
      refuseRelease("WAVES_SKIP_VMP=1 would publish a build TIDAL refuses to play (no VMP signature).");
    }
  }
  // Without it the build can not sign in to Google and the play count sync is
  // off for every user of the release (see googleAuth.ts).
  if (!googleClientSecretForBuild()) {
    refuseRelease(
      "WAVES_GOOGLE_CLIENT_SECRET is not set (in .env or the shell). It is compiled into the " +
        "build so Google sign-in works; get it from Google Cloud → Clients → your desktop client " +
        "(a fork also sets WAVES_GOOGLE_CLIENT_ID; see the README, \"Your own build or fork\").",
    );
  }
  // Untracked files (local notes) do not end up in the build and do not count.
  const trackedChanges = gitOutput(["status", "--porcelain", "--untracked-files=no"]);
  if (trackedChanges) {
    refuseRelease(`commit or stash the changes to tracked files first:\n${trackedChanges}`);
  }
  const { version: appVersion } = JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8"));
  const tag = `v${appVersion}`;
  const headCommit = gitOutput(["rev-parse", "HEAD"]);
  if (!gitOutput(["tag", "--points-at", "HEAD"]).split("\n").includes(tag)) {
    refuseRelease(`HEAD does not carry the tag ${tag} (package.json version ${appVersion}).`);
  }
  // Publishing the draft on GitHub uses the pushed tag; without it GitHub would
  // create the tag on whatever the default branch points at.
  const remoteTag = gitOutput(["ls-remote", "--tags", "origin", `refs/tags/${tag}`, `refs/tags/${tag}^{}`]);
  const remoteCommits = remoteTag.split("\n").filter(Boolean).map((line) => line.split("\t"));
  const remoteCommit = (remoteCommits.find(([, ref]) => ref.endsWith("^{}")) ?? remoteCommits[0])?.[0];
  if (remoteCommit !== headCommit) {
    refuseRelease(`push the tag first (git push origin ${tag}); GitHub does not have it on HEAD.`);
  }
  return tag;
}

const releaseTag = isPublishing ? checkReleaseRequirements() : null;
const electronModuleDir = join(projectRoot, "node_modules", "electron");
// The fork's own dependencies know how to download and unpack its releases.
const requireFromElectron = createRequire(join(electronModuleDir, "package.json"));
const { version } = requireFromElectron("./package.json");
const architecture = process.env.npm_config_arch || "x64";

async function resolveElectronDist() {
  // The build npm already installed is the right one for this machine.
  if (target.electronPlatform === process.platform && architecture === process.arch) {
    return join(electronModuleDir, "dist");
  }
  const distDir = join(
    projectRoot,
    "node_modules",
    ".cache",
    "waves-electron",
    `${target.electronPlatform}-${architecture}`,
  );
  const versionMarker = join(distDir, ".waves-version");
  const isCached =
    existsSync(join(distDir, target.executable)) &&
    existsSync(versionMarker) &&
    readFileSync(versionMarker, "utf8") === version;
  if (isCached) return distDir;

  console.log(`Downloading Electron ${version} for ${target.electronPlatform}-${architecture}…`);
  const { downloadArtifact } = requireFromElectron("@electron/get");
  const zipPath = await downloadArtifact({
    version,
    artifactName: "electron",
    mirrorOptions: { mirror: CASTLABS_MIRROR },
    checksums: requireFromElectron("./checksums.json"),
    platform: target.electronPlatform,
    arch: architecture,
  });
  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });
  const { extract } = requireFromElectron("@electron-internal/extract-zip");
  await extract(zipPath, { dir: distDir });
  writeFileSync(versionMarker, version);
  return distDir;
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: projectRoot, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const electronDist = await resolveElectronDist();
const builderCli = join(projectRoot, "node_modules", "electron-builder", "cli.js");
const builderArgs = [builderCli, target.builderFlag];
if (target.electronPlatform === "win32" && process.platform !== "win32") {
  const hasWine = spawnSync("wine", ["--version"], { stdio: "ignore" }).status === 0;
  if (!hasWine) {
    // The NSIS installer and the icon/version stamp of the .exe are made by
    // Windows programs, which need Wine here. Without it the app is delivered
    // as a zip: unzip it on Windows and run "Waves Desktop.exe".
    console.log(
      "Wine is not installed: building a portable .zip instead of the installer " +
        "(the .exe keeps Electron's default icon). Package on Windows, or install Wine, " +
        "to get the NSIS installer.",
    );
    builderArgs.push("zip", "-c.win.signAndEditExecutable=false");
  }
}
builderArgs.push(`-c.electronDist=${electronDist}`);
// Explicit either way: electron-builder would otherwise decide by itself from
// CI variables and tags whether to upload.
builderArgs.push("--publish", isPublishing ? "always" : "never");
run(process.execPath, builderArgs);
if (releaseTag) {
  console.log(
    `Uploaded to the draft release ${releaseTag}. Publish it on GitHub once both platforms are ` +
      "there (as a pre-release for a beta); the updater ignores drafts.",
  );
}
