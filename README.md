# Waves Desktop

A desktop player for **TIDAL** built with Electron, React, and TypeScript. Privately
authenticated, ad-free: search, albums, playlists, and playback of **full-length** tracks (not
previews) using your paid subscription.

## What it does

- Full-length playback (up to Max quality) through TIDAL's own web player, which runs in a
  hidden window; Waves owns the queue and the interface.
- Home, library (playlists, albums, artists — sortable), releases feed, artist pages, liked
  songs, search on TIDAL or inside your own collection; back / forward buttons like a browser.
- Song lists sort by clicking their column headers (title, then artist, album, duration, plays);
  liked songs and playlists keep their order. Select several songs with Ctrl / Shift and act on all
  of them.
- Queue with shuffle, repeat (off / once / track / all), drag and drop reordering and "Place next
  in queue", restored when the app starts; "Playing from …" links back to the playlist or album.
- **Now playing** panel: large artwork, every artist, play count, the playlists holding the track,
  credits and **synced lyrics** (click a line to jump to it; scroll to read ahead and "Sync" to
  follow the song again).
- Like / unlike, add to or remove from several playlists at once, create a playlist from a
  selection, edit (name, description) and delete playlists; search inside a playlist or album;
  album credits; explicit marks.
- **Play counts** kept locally and **smart shuffle** that plays the least heard tracks first.
- **Favorites**: your most played tracks of the last days.
- Optional **sync of the play counts** across devices through your own Google Drive (or Turso).
- Optional **phone remote**: scan a QR code and control playback from the phone's browser
  (shuffle, repeat, like, and the track's play count, playlists and credits).
- Its own title bar on Linux and Windows, and optionally keeps playing in the tray when the window
  is closed.
- Optional **local library copy** for instant lists and a collection search that also covers
  your playlists.
- Light / dark / system theme.

See [ROADMAP.md](./ROADMAP.md) for the history of the phases.

## How full playback works

TIDAL's audio CDN only serves full tracks to pages on `tidal.com`. Waves therefore loads TIDAL's
web player as it is in a hidden window, signed in with your own account, and tells it what to play. Nothing is downloaded and no request is disguised;
this is the same approach community players such as tidal-hifi use. Details in `AGENTS.md`
("Playback engine").

Two TIDAL sign-ins exist but you sign in once: the **web session** (used by the playback engine,
lyrics and credits) and **Waves' developer app** (a public client id shared by every copy, used for
the catalog API; you can use your own app instead in *Settings*).

## Stack

- **Electron** (fork [castlabs `#v44.1.0+wvcus`](https://github.com/castlabs/electron-releases))
  for Widevine DRM.
- **React 19 + TypeScript + Tailwind CSS 4** (base-ui/shadcn) and Vite (electron-vite).
- **TIDAL's web player** in a hidden window for playback.
- **zustand** (state), **@tanstack/react-query** (data), **node:sqlite** (local DB),
  **Google Drive** (optional play count sync, plain `fetch`), **libSQL/Turso** (advanced alternative), **ws** (phone remote), **safeStorage** for token encryption.

## Requirements

- **Node.js ≥ 22.12** and npm (`.nvmrc` pins 22). Node 16/18 do **not** work: the Castlabs
  Electron fork, `vite`, `electron-vite`, and Tailwind's native `oxide` binding all require
  Node ≥ 20/22 (Tailwind >= 20, the rest >= 22.12).
  - With [nvm](https://github.com/nvm-sh/nvm) on Windows: `nvm install 22 && nvm use 22`.
- Linux: Wayland/X11. On Linux the app launches with `--no-sandbox --in-process-gpu --no-zygote`,
  applied automatically by `scripts/runElectron.mjs` and by the packaged builds (those flags are
  Linux-only and are not passed on Windows).
- **Windows only:** Python 3 and a free castlabs EVS account to VMP-sign Electron; without it
  nothing sounds (see [Windows only: VMP signing](#windows-only-vmp-signing-with-castlabs-evs)).
  Linux needs nothing of this.
- A paid (subscribed) TIDAL account for full-length playback.
- Nothing else: no TIDAL developer account, no database. Syncing play counts between computers
  only needs a Google account (optional).

## Getting started

```bash
npm install        # postinstall downloads the Castlabs Electron binary for your OS automatically
cp .env.example .env   # optional (Windows: copy .env.example .env); only for development overrides
npm run vmp:sign   # Windows only, once per Electron install (see the VMP section below)
npm run dev        # opens the app window
```

`npm install` is plug-and-play on every OS: the `postinstall` hook
(`scripts/ensureElectron.mjs`) runs the Electron fork's own installer when the binary is missing,
so no manual download step is needed.

### Environment variables (`.env`)

Development only: a packaged build is configured from *Settings* and keeps everything in its data
folder (`settings.ini`, the database and an encrypted secrets file; *Settings → App data* shows
and moves it). Values set in `.env` win over the saved ones. Never commit `.env`:

| Variable | Required | Purpose |
|---|---|---|
| `TIDAL_CLIENT_ID` | No (dev override) | Another TIDAL Dashboard app than Waves' own |
| `TIDAL_CLIENT_SECRET` | No | Its secret, if it has one (public clients do not) |
| `TIDAL_REDIRECT_URI` | No | Dashboard login callback (default `http://127.0.0.1:8899/tidal-callback`; loopback http with port and path) |
| `TURSO_DATABASE_URL` | No (dev override) | Turso cloud DB for the play count sync (replaces Google Drive) |
| `TURSO_AUTH_TOKEN` | No | Turso auth token |
| `REMOTE_CONTROL_WEBSOCKET_PORT` | No | Mobile remote-control WebSocket port (default `47836`) |
| `LOCAL_SQLITE_PATH` | No | Override SQLite path (defaults to the data folder) |
| `WAVES_GOOGLE_CLIENT_ID` | No (build) | Google OAuth client compiled into the build; empty = Waves' own (see [Your own build or fork](#your-own-build-or-fork)) |
| `WAVES_GOOGLE_CLIENT_SECRET` | For Google sync (build) | Its secret; without it the build has no Google Drive sync. Required by `npm run release:*` |

> Only when you use your own TIDAL app: register the redirect URI
> `http://127.0.0.1:8899/tidal-callback` in the Dashboard (or the one set in `TIDAL_REDIRECT_URI`)
> and enable the scopes `user.read`, `collection.read`, `collection.write`, `playlists.read`,
> `playlists.write`, `playback`, `search.read`, `recommendations.read`. If the scopes change, log
> out and in once to re-mint the tokens.

### Initial flow (first run)

1. **Sign in with TIDAL**: a TIDAL window opens; sign in, then allow Waves in the second window
   (usually one click). Both close by themselves. That is all the setup there is.
2. **Widevine**: the DRM module is downloaded on the first launch and is ready from the second
   one (see `AGENTS.md`, "How Widevine is delivered"). On Windows the build must also be
   VMP-signed (see below).
3. Optional, all in *Settings*: *Play count sync* ("Continue with Google" opens your browser; the
   counts go to a hidden folder of your own Drive that only Waves can see; Turso is the advanced
   alternative), phone remote, local library copy, play threshold, shuffle mode, Favorites size,
   your own TIDAL developer app, *App data* (data folder) and *Account* (log out).

If something misbehaves, read `logs/main.log` in the data folder (*Settings → App data → Open
folder*): it records failed loads, crashed processes and the state of every playback.

## Your own build or fork

Waves ships two public client ids in the code; everything else that is yours stays in `.env`.

| What | Where | Without changing it |
|---|---|---|
| TIDAL developer app | `DEFAULT_TIDAL_CLIENT_ID` in `electron/main/validation.ts` | Works: Waves' app is a public client with no secret, but every copy shares its request budget |
| Google OAuth client (play count sync) | `WAVES_GOOGLE_CLIENT_ID` / `WAVES_GOOGLE_CLIENT_SECRET` in `.env`, compiled in at build time | The build works, but *Continue with Google* is off: the secret of Waves' client is not in the repo |
| Update server | `publish` in `electron-builder.yml` (owner / repo) | Your releases would look for updates in this repo |
| Home page and privacy policy | `docs/` (GitHub Pages) | Google's consent screen needs your own copy |

**TIDAL** (optional): register an app at <https://developer.tidal.com/dashboard>, add the redirect
URI `http://127.0.0.1:8899/tidal-callback` and the scopes listed above, leave it without a secret
(public client) and put its client id in `DEFAULT_TIDAL_CLIENT_ID`. For development alone,
`TIDAL_CLIENT_ID` in `.env` is enough.

**Google** (for the Google Drive sync), in <https://console.cloud.google.com>:
1. Create a project and enable the **Google Drive API** (*APIs & Services → Library*).
2. *Google Auth Platform → Branding*: app name, support e-mail, and the URLs of your home page and
   privacy policy (publish your edited copy of `docs/` with GitHub Pages: *Settings → Pages →
   Deploy from a branch → main, /docs*). Add the Pages domain under *Authorized domains*.
3. *Data access → Add scopes*: `.../auth/drive.appdata`, `openid`, `.../auth/userinfo.email`. None
   is sensitive, so Google does not review the app.
4. *Audience*: *External*, then **Publish app** (in *Testing* the sign-in expires after 7 days).
5. *Clients → Create client → Desktop app*. Copy the client id and secret into `.env`:
   ```env
   WAVES_GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
   WAVES_GOOGLE_CLIENT_SECRET=GOCSPX-...
   ```
   Then build or package as usual; `npm run dev` reads the same values. Never commit `.env`.

## Packaging & distribution

Packaging uses [`electron-builder`](https://www.electron.build) configured in
`electron-builder.yml`, run through `scripts/packageApp.mjs`. The script downloads the Castlabs
Electron build of the **target** platform (cached in `node_modules/.cache/waves-electron/`) and
points electron-builder at it, so packaging never uses the standard Electron releases.

```bash
npm run package:linux   # → dist/waves-desktop-*.AppImage, dist/waves-desktop_*_amd64.deb
npm run package:win     # on Windows (or Linux with Wine) → VMP-signed dist/waves-desktop-setup-*.exe
                        # on Linux without Wine → dist/waves-desktop-*-win-portable.zip
```

Artifacts land in `dist/` (gitignored). Icons live in `resources/` (`icon.png` for Linux,
`icon.ico` for Windows).

### Windows only: VMP signing with castlabs EVS

> **This step is only for Windows.** On Linux there is no VMP check: `npm run dev`,
> `npm run package:linux`, the AppImage and the .deb play without any signing.

On Windows, TIDAL's license server only grants Widevine licenses to an Electron build carrying a
production **VMP signature** (Verified Media Path). The Castlabs build ships with a development
signature only, so without re-signing a track loads but never sounds (the web player reports
`PlaybackError: S6007`; the server answers `ACCESS_DENIED, vmp: null`). Castlabs signs builds for
free through its **EVS** service.

**1. Create the EVS account (once per person).** Python 3 is needed; the tool is not an npm
dependency.

```powershell
python -m pip install --upgrade castlabs-evs
python -m castlabs_evs.account signup     # asks for name, email and password, then a code sent by email
```

On any other machine (or when the session expires and signing fails), log in again with the same
account instead of signing up:

```powershell
python -m castlabs_evs.account reauth
```

**2. Sign the development build** (needed for sound in `npm run dev` on Windows):

```powershell
npm run vmp:sign      # signs node_modules/electron/dist
```

Repeat it whenever the Electron binary is reinstalled (fresh clone, `node_modules` deleted,
Electron upgraded).

**3. Package.** `npm run package:win` signs the packaged app automatically (`scripts/vmpSign.mjs`
is electron-builder's `afterSign` hook, so it runs after any Authenticode signing and before the
installer is built). If EVS is not installed the command fails with these instructions;
`WAVES_SKIP_VMP=1` packages without signing, but that build will not play on Windows.

The signature travels inside the package (`Waves Desktop.exe.sig` next to the executable), so a
signed installer works on **any** Windows PC: Python and the EVS account are only needed on the
machine that builds it. Every new build is signed again by the hook.

## Automatic updates

From version 0.6.0 Waves updates itself from this repository's
[GitHub Releases](https://github.com/JoelGrullon12/waves-desktop/releases). It looks for a new
version at start and every 6 hours (or with *Settings → Updates → Check for updates*), **asks
before downloading**, and installs the downloaded version when you click *Restart to update* or
close the app. Only the changed parts are downloaded when possible. Settings, play counts, the
TIDAL session and the Widevine CDM are kept.

- **Windows:** the installer (`waves-desktop-setup-<version>.exe`) updates itself.
- **Linux:** the **AppImage** updates itself; the `.deb` does not (install the new one by hand).
  If a launcher points at the AppImage file, rename it without the version (for example
  `waves-desktop.AppImage`): the update then replaces it in place instead of writing a file with
  the new version's name.
- **Beta versions:** *Settings → Updates → Beta versions* also offers pre-releases. Turning it off
  does not go back to the stable version; Waves waits for the next stable one newer than the beta.
- Versions before 0.6.0 do not have the updater: install 0.6.0 by hand once.

### Making a release (maintainer)

1. Bump `version` in `package.json` (a beta looks like `0.6.1-beta.1`), commit, then tag and push:
   `git tag -a v<version> -m "Waves <version>" && git push origin main v<version>`.
2. Export a GitHub token with write access to the repo's releases **in the shell only** (never in
   `.env` or anything packaged): `export GH_TOKEN=...` (PowerShell: `$env:GH_TOKEN = "..."`).
3. On Bazzite: `npm run release:linux`. On the Windows PC: `npm run release:win` (VMP-signed;
   needs the EVS account, see above). Both upload to the same **draft** release `v<version>`:
   the installer or AppImage, its `.blockmap`, `latest.yml` / `latest-linux.yml` and the `.deb`.
4. On GitHub, add the notes and publish the draft (tick *Set as a pre-release* for a beta). Apps
   ignore drafts; once it is published they find it on their next check.

The release command refuses to run without `GH_TOKEN`, with `WAVES_SKIP_VMP=1`, for Windows from
Linux, with uncommitted changes to tracked files, or if `HEAD` does not carry the pushed tag
`v<version>`. Keep the `.blockmap` files of older releases: the differential download needs them.

## Structure

```
electron/main/    auth, webSessionAuth, tidalWebPlayer (engine), catalog, database, play counts,
                  smart shuffle, Turso sync, phone remote, local library copy, updater
electron/preload/ contextBridge → window.api
src/store/        Zustand stores (player, queue, session, liked, preferences, cache, updates)
src/services/     playbackService (engine commands/events), tidalCatalogService
src/views/        Login, Home, Songs, Search, Favorites, Library, Releases, Artist, MediaDetail, Settings
src/components/   layout, media, player, settings, tracks, ui
scripts/          ensureElectron, runElectron, packageApp, vmpSign, driveApp
resources/        App icons
```

Architecture details, decisions, and known pitfalls: [AGENTS.md](./AGENTS.md).
Product roadmap and phases: [ROADMAP.md](./ROADMAP.md).

## Legal notice

A personal project for learning purposes. Waves is not an official TIDAL product. Playback uses
the authenticated session of your own paid account. It does not ship downloaded content or share
credentials.