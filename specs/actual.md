# Sesión actual — Phase 11: detalles extra (y prueba real del updater)

Estado: ⏳ por empezar (abrir con `/flow:start`). Sesión anterior: Phase 10 (updater, 0.6.0),
archivada en `specs/history/2026-11-28-updater-0.6.0.md`.

## Objetivo
Los cambios que el usuario elija de la Phase 11 (`ROADMAP.md`), publicados como la siguiente
versión, que sirve además de **prueba real del updater**: la 0.6.0 instalada debe actualizarse sola
a ella en Windows (nsis) y en Linux (AppImage).

## Plan (prellenado desde "Pendiente" de la sesión anterior; repasar al abrir)
- [ ] Si falta: `npm run release:win` en el PC con Windows (sube el `.exe` firmado con VMP, su
  blockmap y `latest.yml` al borrador `v0.6.0`) y publicar el borrador con las notas.
- [ ] Instalar la 0.6.0 a mano: Windows encima de la 0.5.1 (conserva datos y sesión); AppImage en
  Linux.
- [ ] Cambios de la Phase 11 que pida el usuario (ver Preguntas abiertas).
- [ ] Publicar la versión siguiente y probar el ciclo: se ofrece, "Download" (diferencial en el
  log), "Restart to update", arranca la nueva, reproduce FULL (VMP en Windows) y conserva
  `settings.ini`, BD, `app-secrets` y sesión. Si se publica como beta (`-beta.1`), probar además
  que con el interruptor beta apagado no se ofrece.
- [ ] Probar "Change location…" de la carpeta de datos desde la AppImage (relanza `$APPIMAGE`).

**Criterio de aceptación** (Phase 10, pendiente de la prueba real): desde una versión con updater,
publicar una release en GitHub basta para que Windows (nsis) y Linux (AppImage) se actualicen sin
reinstalar a mano, reproduzcan FULL y conserven configuración, BD y sesión.

## Preguntas abiertas
- ¿Qué cambios de la Phase 11 entran en la próxima versión? Recomendado: un bloque pequeño de
  "Detalles visuales" para publicar pronto y probar el updater.
  Respuesta:
- ¿Número de versión? Recomendado: `0.7.0` estable (o `0.7.0-beta.1` si se quiere probar también
  el canal beta).
  Respuesta:

## Hecho

## Decisiones

## Pendiente / próximos pasos

## Estado del repo
