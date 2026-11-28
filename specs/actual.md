# Sesión actual — Phase 10: actualizaciones automáticas (0.6.0)

Estado: 🔄 en curso (abierta 2026-11-28; plan repasado y aprobado con luz verde por el usuario el
2026-11-28). Sesión anterior: la release 0.5.1, archivada en `specs/history/2026-11-17-release-0.5.1.md`.

## Objetivo
`electron-updater` con GitHub Releases como servidor: desde la 0.6.0, Windows (nsis) y Linux
(AppImage) se actualizan solos. Las decisiones (versión 0.6.0, preguntar antes de descargar, busca
al arrancar y cada 6 h, canal beta con interruptor, release en borrador que el usuario publica,
AppImage + `.deb`) están en "Decisiones tomadas" de `ROADMAP.md` (2026-11-17).

## Plan (aprobado el 2026-11-17; repasado y aprobado de nuevo el 2026-11-28 con B0 y B6 ajustados)
- [x] **B0. Docs de arranque:** este archivo con el estado inicial; `ROADMAP.md` con la Fase C → ✅
  (todos sus ítems hechos, criterio validado en Bazzite y Windows el 2026-11-17) y la Phase 10 con
  los ajustes de B6. Verifica: diff.
- [x] **B1. Dependencia** `electron-updater` (en `dependencies`). Verifica: `npm run verify`.
- [x] **B2. `electron-builder.yml`:** `publish: { provider: github, owner: JoelGrullon12, repo:
  waves-desktop, releaseType: draft }`; `artifactName` sin espacios (p. ej.
  `waves-desktop-${version}.${ext}`, nsis `waves-desktop-setup-${version}.${ext}`). Se mantienen
  `appId` y `productName` para que la 0.6.0 se instale encima de la 0.5.1.
  Verifica: `package:linux` genera `latest-linux.yml` cuyo `path`/`url` coincide con el archivo.
- [x] **B3. Lógica pura + tests** (`electron/main/appUpdateState.ts` + `.test.ts`): estado
  `AppUpdateStatus` (`unsupported | idle | checking | available | not-available | downloading |
  downloaded | error`) a partir de los eventos del updater, y `updateSupport(...)`: no soportado en
  dev (`!app.isPackaged`), en Linux sin `APPIMAGE` (`.deb`) y sin `resources/app-update.yml`
  (zip portable). Verifica: `npm test`.
- [x] **B4. `electron/main/appUpdater.ts`** (patrón de `metadataCache.ts`): `autoDownload = false`,
  `autoInstallOnAppQuit = true`, `allowPrerelease` desde `updates.prerelease` en `settings.ini`,
  logger al `main.log`. Primera búsqueda ~10 s tras abrir la ventana, luego cada 6 h. IPC con
  `handleTrusted`: `updater:get-status`, `updater:check`, `updater:download`, `updater:install`
  (`quitAndInstall` silencioso y relanzando), `updater:set-prerelease`; evento `updater:status`.
  Verifica: typecheck/lint; en `npm run dev` el estado es `unsupported` y no sale ninguna petición.
- [x] **B5. Renderer:** tipos (`src/types/player.ts`, `src/types/global.d.ts`), preload, store/hook;
  `src/components/settings/UpdatesSection.tsx` (versión actual, estado, "Buscar actualizaciones",
  "Descargar", progreso, "Reiniciar para actualizar", interruptor beta con su aclaración); aviso
  discreto abajo en `Sidebar.tsx` cuando hay versión disponible o lista, que lleva a Settings.
  Verifica: `npm run verify` + revisión en `npm run dev`.
- [x] **B6. `scripts/packageApp.mjs --publish`** + `release:linux` / `release:win`: pasa
  `--publish always`; exige `GH_TOKEN` en el entorno (nunca empaquetado). Se niega: con
  `WAVES_SKIP_VMP=1` en Windows; con cambios en archivos con seguimiento (`git status --porcelain
  --untracked-files=no`, para que las notas de release fuera de git no lo bloqueen); y si `HEAD` no
  tiene el tag `v<version>` (si no, GitHub crearía el tag en otro commit al publicar el borrador).
  Verifica: cada negativa da un mensaje claro; `Waves Desktop v0.5.md` sin seguimiento no bloquea.
- [x] **B7. Docs:** `AGENTS.md` (updater y publicación, regla "Personal use only" reescrita, canales
  `updater:*`, árbol, `GH_TOKEN` solo de desarrollo), `README.md` (cómo sacar una release, beta
  incluida), `ROADMAP.md` (Phase 10 → ✅).
- [ ] **B8. Prueba real** (el usuario en Windows; Linux aquí):
  1. Release 0.6.0 (borrador → publicada); instalarla a mano encima de la 0.5.1 en Windows
     (conserva datos y sesión); AppImage 0.6.0 en Linux.
  2. Publicar `0.6.1-beta.1` como pre-release: con beta apagado no se ofrece; encendido se ofrece,
     "Descargar" (el log muestra descarga diferencial), "Reiniciar", arranca la versión nueva,
     reproduce FULL (VMP en Windows) y conserva `settings.ini`, BD, `app-secrets` y sesión.
  3. Linux: la AppImage nueva relanza con `--no-sandbox --in-process-gpu --no-zygote` (riesgo a
     comprobar; si no los pasa, ajustar el relanzamiento).

**Criterio de aceptación** (Phase 10): desde una versión con updater, publicar una release en GitHub
basta para que Windows (nsis) y Linux (AppImage) se actualicen sin reinstalar a mano, reproduzcan
FULL y conserven configuración, BD y sesión.

## Preguntas abiertas

(Ninguna.)

## Hecho
- **B0** (2026-11-28): `actual.md` y `ROADMAP.md` (Fase C → ✅, ajustes de B6).
- **B1:** `electron-updater` 6.8.11 en `dependencies`; electron-builder lo mete en el asar (verificado).
- **B2:** `publish` (GitHub, draft) y nombres sin espacios (`waves-desktop-<v>.AppImage`,
  `waves-desktop-setup-<v>.exe`, zip `waves-desktop-<v>-win-portable.zip`; el `.deb` queda igual).
  AppImage de prueba en el scratchpad: `latest-linux.yml` apunta al archivo y hay `app-update.yml`.
- **B3:** `appUpdateState.ts` + 10 tests (estados, soporte, beta, errores).
- **B4:** `appUpdater.ts` + registro en `index.ts`. Dev: `updater: off (development)`, estado
  `unsupported`, sin peticiones. AppImage empaquetada (perfil desechable): a los ~10 s consulta
  GitHub y da 404 por `latest-linux.yml` en v0.5.1 (esperado: la 0.5.1 no lo publicó); el beta se
  guarda en `settings.ini` y vuelve a buscar por el feed.
- **B5:** tipos, preload, `updateStore`, `UpdatesSection` (en Settings, sobre Account) y aviso en
  la barra lateral. Revisado en `npm run dev` (captura del estado "unsupported").
- **B6:** `--publish` + `release:linux`/`release:win` y `--publish never` explícito en `package:*`.
  Probado: argumento inválido, sin `GH_TOKEN`, Windows desde Linux, cambios con seguimiento, y en
  un worktree limpio con las notas sin seguimiento → llega a la comprobación del tag y se niega.
- **B7:** `AGENTS.md` (propósito y "Personal use" reescritos, `electron-updater`, `updater:*`,
  `updates.prerelease`, `GH_TOKEN`, árbol, runbook, sección del updater), `README.md` (updates,
  cómo sacar una release), `ROADMAP.md` (casillas de la Phase 10; sigue 🔄 hasta B8).
- `npm run verify` verde (281 tests).

## Decisiones
- **Fase C cerrada** (2026-11-28, al abrir la sesión): todos sus ítems estaban hechos y su criterio
  se validó el 2026-11-17; el ROADMAP seguía marcándola 🔄.
- **B6 ignora los archivos sin seguimiento y exige el tag en `HEAD`** (usuario, 2026-11-28).
- **Los flags de Linux siempre, se abra como se abra** (usuario, 2026-11-28): el `AppRun` de
  electron-builder solo añade `--no-sandbox` si no hay user namespaces y `linux.executableArgs`
  solo llega al `.desktop`. Abierta sin flags, la AppImage muere antes de cualquier código de la
  app ("Zygote process exited prematurely", SIGTRAP; probado), así que no puede arreglarse desde
  `main`. Solución: hook `afterPack` (`scripts/linuxLauncher.mjs`) que deja `waves-desktop.bin` y
  un script `waves-desktop` que lo lanza con los 3 flags; `executableArgs: []`. El updater vuelve a
  `quitAndInstall(true, true)` y el relanzamiento al mover la carpeta de datos usa `$APPIMAGE`.
  Probado: AppImage abierta sin argumentos → proceso con los 3 flags, sin crash, updater activo.
- **`release:win` solo en Windows** (2026-11-28): desde Linux saldría el zip portable, sin
  updater ni firma VMP de producción.

## Pendiente / próximos pasos
- **B8 (prueba real), con el usuario:** subir `version` a `0.6.0`, commit, tag `v0.6.0` y push
  (pide orden del usuario); `GH_TOKEN` en la shell; `npm run release:linux` aquí y
  `npm run release:win` en Windows; publicar el borrador. Luego `0.6.1-beta.1` como pre-release
  para probar el ciclo completo (pasos 2-3 del plan).
- B8: probar también "Change location…" de la carpeta de datos desde la AppImage (relanza
  `$APPIMAGE`; sin probar en vivo porque pide el diálogo nativo).

## Estado del repo
- Al abrir (2026-11-28): `main` = `origin/main` en `016e5f2`; sin cambios con seguimiento; solo
  `Waves Desktop v0.5.md` sin seguimiento (notas de la 0.5.1, fuera de git a propósito).
