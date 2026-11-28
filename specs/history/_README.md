# Plans históricos (cerrados)

Handoffs de sesiones ya cerradas y commiteadas. Se conservan como referencia técnica
(por qué / cómo se resolvió cada cosa) — no representan trabajo en curso. El plan
activo es `2026-09-19-home-feature-plan.md`.

| Archivo | Sesión | Resultado |
|---|---|---|
| `2026-09-14-full-playback.md` | 2026-09-14 | Full-length playback vía sesión web first-party (`webSessionAuth.ts`) — `d86f41e` |
| `2026-09-15-liked-songs.md` | 2026-09-15 | Pantalla `/songs` con infinite scroll + shuffle de biblioteca completa — `4c6760b` |
| `2026-09-15-build-distribution.md` | 2026-09-15 | Causas raíz de build/packaging corregidas (postinstall, `electronDist`, Node 22) — `3126d03` |
| `2026-11-16-reproductor-completo-fases-r-a-8.md` | 2026-11-15/16 | Motor web de TIDAL, reproductor completo, play counts + smart shuffle, Turso, control remoto, Favorites, copia local de la biblioteca |
| `2026-11-17-details-y-windows.md` | 2026-11-16/17 | Phase 9 (`details.md`): configuración sin `.env`, Now playing con letras y créditos, edición de playlists; Windows: pantalla en blanco resuelta y sonido con la firma VMP de castlabs EVS |
| `2026-11-17-release-0.5.1.md` | 2026-11-17/28 | Repo público y primera release de GitHub (0.5.1, a mano) |
| `2026-11-28-updater-0.6.0.md` | 2026-11-28 | Phase 10: actualizaciones automáticas con `electron-updater` + GitHub Releases, `release:*`, lanzador de Linux con los flags de Chromium — `d2e5d66`, release 0.6.0 |

Pendiente heredado de build-distribution: validar `npm install` + `npm run dev` +
`npm run package:win` en la W11 (→ `2026-09-19-home-feature-plan.md`).