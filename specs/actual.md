# Sesión actual — Phase 10: actualizaciones automáticas (0.6.0)

Estado: ⏳ por empezar (abrir con `/flow:start`). Sesión anterior: la release 0.5.1, archivada en
`specs/history/2026-11-17-release-0.5.1.md`.

## Objetivo
`electron-updater` con GitHub Releases como servidor: desde la 0.6.0, Windows (nsis) y Linux
(AppImage) se actualizan solos. Las decisiones (versión 0.6.0, preguntar antes de descargar, busca
al arrancar y cada 6 h, canal beta con interruptor, release en borrador que el usuario publica,
AppImage + `.deb`) están en "Decisiones tomadas" de `ROADMAP.md` (2026-11-17).

## Plan (aprobado el 2026-11-17; repasar al abrir la sesión)
- [ ] **B1. Dependencia** `electron-updater` (en `dependencies`). Verifica: `npm run verify`.
- [ ] **B2. `electron-builder.yml`:** `publish: { provider: github, owner: JoelGrullon12, repo:
  waves-desktop, releaseType: draft }`; `artifactName` sin espacios (p. ej.
  `waves-desktop-${version}.${ext}`, nsis `waves-desktop-setup-${version}.${ext}`). Se mantienen
  `appId` y `productName` para que la 0.6.0 se instale encima de la 0.5.1.
  Verifica: `package:linux` genera `latest-linux.yml` cuyo `path`/`url` coincide con el archivo.
- [ ] **B3. Lógica pura + tests** (`electron/main/appUpdateState.ts` + `.test.ts`): estado
  `AppUpdateStatus` (`unsupported | idle | checking | available | not-available | downloading |
  downloaded | error`) a partir de los eventos del updater, y `updateSupport(...)`: no soportado en
  dev (`!app.isPackaged`), en Linux sin `APPIMAGE` (`.deb`) y sin `resources/app-update.yml`
  (zip portable). Verifica: `npm test`.
- [ ] **B4. `electron/main/appUpdater.ts`** (patrón de `metadataCache.ts`): `autoDownload = false`,
  `autoInstallOnAppQuit = true`, `allowPrerelease` desde `updates.prerelease` en `settings.ini`,
  logger al `main.log`. Primera búsqueda ~10 s tras abrir la ventana, luego cada 6 h. IPC con
  `handleTrusted`: `updater:get-status`, `updater:check`, `updater:download`, `updater:install`
  (`quitAndInstall` silencioso y relanzando), `updater:set-prerelease`; evento `updater:status`.
  Verifica: typecheck/lint; en `npm run dev` el estado es `unsupported` y no sale ninguna petición.
- [ ] **B5. Renderer:** tipos (`src/types/player.ts`, `src/types/global.d.ts`), preload, store/hook;
  `src/components/settings/UpdatesSection.tsx` (versión actual, estado, "Buscar actualizaciones",
  "Descargar", progreso, "Reiniciar para actualizar", interruptor beta con su aclaración); aviso
  discreto abajo en `Sidebar.tsx` cuando hay versión disponible o lista, que lleva a Settings.
  Verifica: `npm run verify` + revisión en `npm run dev`.
- [ ] **B6. `scripts/packageApp.mjs --publish`** + `release:linux` / `release:win`: pasa
  `--publish always`; exige `GH_TOKEN` en el entorno (nunca empaquetado); se niega con
  `WAVES_SKIP_VMP=1` en Windows y con el árbol git sucio. Verifica: sin token falla con mensaje claro.
- [ ] **B7. Docs:** `AGENTS.md` (updater y publicación, regla "Personal use only" reescrita, canales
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

## Decisiones

## Pendiente / próximos pasos

## Estado del repo
