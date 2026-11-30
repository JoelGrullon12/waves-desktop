# Sesión actual — publicar la 0.7.0 y empezar la Phase 11 (detalles)

Estado: ⏳ por empezar (abrir con `/flow:start` en modo Plan).
Sesión anterior: la Phase P (plug and play, 0.7.0), archivada en
`specs/history/2026-11-30-plug-and-play-0.7.0.md`.

## Objetivo
1. Terminar la 0.7.0: subir Windows al borrador, publicarlo y hacer la prueba real del updater.
2. Empezar la Phase 11 (`ROADMAP.md`): detalles visuales y mejora del control remoto.

## Plan (prellenado desde el pendiente de la sesión anterior)
- [ ] Windows: añadir `WAVES_GOOGLE_CLIENT_SECRET` al `.env` del PC, `git pull`,
  `npm run release:win` (sube al borrador `v0.7.0`), y publicar el borrador a mano en GitHub.
- [ ] Google Auth Platform → Audience: "In production"; las páginas de `docs/` cargan en GitHub Pages
  (`https://joelgrullon12.github.io/waves-desktop/` y `/privacy.html`).
- [ ] Prueba real del updater: 0.6.0 instalada (Windows nsis y AppImage) → ofrece, descarga e
  instala la 0.7.0. Si falta, instalar antes la 0.6.0 a mano.
- [ ] Criterio de aceptación de la Phase P con la build empaquetada: perfil limpio, un solo login,
  FULL, biblioteca; "Continue with Google" en dos equipos.
- [ ] Repetir "Change location…" con la AppImage 0.7.0 (perfil de prueba:
  `WAVES_USER_DATA_DIRECTORY=/tmp/waves-prueba`); la 0.6.0 no volvía a abrir (arreglado en 0.7.0).
- [ ] Phase 11: planificar con el usuario a partir de `ROADMAP.md`.

## Preguntas abiertas
1. **Límite por client id.** Todas las copias comparten unas 2-3 peticiones/s de la app `Waves`
   (unas decenas de personas navegando a la vez; escuchar no cuenta). ¿Seguir así, pedir a TIDAL el
   modo de producción, o algo más? *Recomendado:* seguir y pedir producción en paralelo; quien
   necesite más usa su propia app en Ajustes.

   Respuesta:

## Decisiones

## Hecho

## Pendiente / próximos pasos

## Estado del repo
