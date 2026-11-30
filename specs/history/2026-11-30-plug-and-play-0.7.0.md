# Sesión actual — Phase P: plug and play (solo login de TIDAL + sincronización con Google Drive)

Estado: ✅ cerrada 2026-11-30 (desarrollo con luz verde del usuario el 2026-11-28). Sale como 0.7.0:
borrador de la release con Linux subido; falta Windows y publicarla (ver "Pendiente").
Sesión anterior: `specs/history/2026-11-28-updater-0.6.0.md`.

## Objetivo
Que un usuario nuevo solo tenga que **iniciar sesión con TIDAL**. Para sincronizar conteos entre
equipos, solo pulsar **"Continuar con Google"**. Fuera el registro de una app en el TIDAL Developer
Dashboard, el pegado de client id/secret, el paso aparte "Conectar reproducción" y la cuenta y BD
de Turso. Lo local se queda como está.

**Criterio de aceptación.**
- Con un perfil limpio y la build empaquetada, un único flujo de login con una cuenta TIDAL
  cualquiera (no la del desarrollador) basta para reproducir FULL y usar la biblioteca.
- Dos equipos conectados a la misma cuenta de Google suman sus conteos sin perder reproducciones.
- Quien ya tiene credenciales propias o Turso sigue funcionando sin hacer nada.

## Decisiones (usuario, 2026-11-28)
- **Login: opción B.**
  - Una sola app del proyecto en el Dashboard. Su client id va en el código como cliente público
    PKCE **sin secreto**, lo que los Developer Terms 3.0 §I.2 permiten.
  - "Usar mi propio client id" queda como opción avanzada.
  - Descartada la opción A (token de la sesión web para toda la API): TIDAL la llama "unauthorized",
    Waves se haría pasar por tidal.com, y si TIDAL rota ese client id se caen reproducción y
    biblioteca a la vez. Queda solo como contingencia si B no funciona.
  - Se mantiene la regla de no usar la sesión web para saltarse el nivel de acceso (portadas).
- **Sincronización: Google Drive `appDataFolder`** (scope `drive.appdata`).
  - Es un scope no sensible: sin revisión de Google, sin pantalla de "app no verificada", sin tope
    de usuarios.
  - No hace falta la app de escritorio de Google Drive: Waves llama a la API de Drive por HTTPS.
  - El proyecto de Google tiene que estar **publicado** (en "Testing" los permisos caducan a los 7
    días), con página de inicio y política de privacidad.
  - Turso pasa a opción avanzada.
- **Sin servidor propio:** se mantiene "nothing is hosted for others".
- **Respuestas a las preguntas abiertas (2026-11-28):**
  - **App del proyecto:** se llama `Waves` y su client id es `MVzpP0BKuIlpLtVG`. Es un id público;
    el secreto nunca va al repo.
  - **Segunda cuenta:** una cuenta del plan familiar del usuario. Cada miembro de un plan familiar
    de TIDAL tiene su propia cuenta y su propio login, así que sirve como "otra cuenta".
  - **Google:** el usuario ya activó GitHub Pages sobre `main` / `docs`. Yo escribo las páginas y,
    al final, le explico cómo crear el proyecto de Google Cloud.
  - **Conteos: registro de eventos, no un contador que se incrementa.**
    - Cada reproducción contada es un evento con id propio: `(event_id, track_id, device_id,
      played_at)`.
    - Sincronizar es unir conjuntos de eventos, así que un equipo que estuvo un tiempo fuera
      aporta sus eventos al volver y se suman.
    - Los conteos previos a la migración se conservan como "legacy" del equipo y también se suman.
      La excepción es un equipo que ya sincronizaba con Turso: sus conteos ya eran el total
      compartido, así que entre equipos sincronizados cuenta el máximo y no la suma, para no
      contar dos veces.
  - **Versión:** `0.7.0`.

- **Forks y builds propias (2026-11-30, a raíz de una pregunta del usuario):** el client id de Google
  se compila igual que el secreto (`WAVES_GOOGLE_CLIENT_ID`, vacío = el de Waves), para que un fork
  use su propio cliente sin tocar código; el README ("Your own build or fork") dice qué cambiar.
  El client id en el código no es un riesgo: viaja dentro de cada build y en la URL de Google.
- **Commit, push y borrador de la 0.7.0 (2026-11-30, orden del usuario):** un solo commit en `main`,
  tag `v0.7.0`, `release:linux` desde Bazzite; Windows lo sube el usuario desde su PC.

## Hallazgos de la investigación (2026-11-28)
Informes completos (en el scratchpad de la sesión, pueden borrarse):
`/tmp/claude-1000/-var-home-joelgrullon12-Projects-waves-desktop/aceb44b6-2665-46ef-ae00-fced3af8a678/scratchpad/reports/`
(`Waves sin credenciales externas.md`, `Cuota TIDAL app compartida.md`).

- **Niveles de acceso de la API v2** (spec OpenAPI 1.10.277): THIRD_PARTY < PARTNER < INTERNAL. Todo
  lo que Waves pide con el token del Dashboard es THIRD_PARTY. Letras, créditos y portadas son
  INTERNAL, y por eso solo responden a la sesión web.
- **Cuota compartida:** TIDAL no publica cifras. Lo medido (Setlistify, jun-2026, y nuestro
  `main.log`, 325 reintentos del 17 al 28-nov):
  - Ráfaga de unas 8 peticiones, luego unas 1–3 req/s sostenidas.
  - Los 429 traen `Retry-After: 4` fijo.
  - No se ha visto tope diario ni tope de usuarios por app en modo desarrollo.
  - No se sabe si el límite es por client id o por usuario: lo decide la prueba (b) de la Fase 1.
- **Techo de la opción B.** Escuchar no gasta cuota (motor web y sesión web).

  | Caso | Navegando a la vez | Usuarios diarios |
  |---|---|---|
  | Peor caso (por client id), código actual | 3–30 | 25–75 |
  | Peor caso, optimizado (Fase 2) | 6–45 | 60–290 |
  | Límite por usuario | sin techo por número de usuarios | sin techo por número de usuarios |

- **Gasto por usuario hoy:**
  - Un arranque hace 160–1.000 peticiones (12–20 req/s de pico).
  - Unas 600 al día un usuario típico y hasta 2.700 uno intensivo con la copia local, que relee toda
    la biblioteca en cada arranque.
  - `retry` de TanStack (3) × reintentos del main (4) da hasta 20 llamadas por consulta fallida.
- **Refresh tokens:** TIDAL los rota e invalida el anterior (python-tidal 0.9.0). `auth.ts` y
  `webSessionAuth.ts` refrescan sin *single-flight*.
- **Fallo de la sincronización actual:** "gana el conteo mayor" (`playSync.ts`) pierde
  reproducciones. Si dos equipos parten de 5 y suman 3 y 2, queda 8 en vez de 10. Se corrige con
  contadores por dispositivo (G-Counter).
- **Mixes de Inicio:** las rutas `/userRecommendations/me/relationships/{myMixes,discoveryMixes}` dan
  404 desde el 2026-09-14 según mixarr #81, lo que coincide con el backlog de `ROADMAP.md`.

## Plan
### Fase 1 — Pruebas en vivo (deciden si B es viable; necesitan las preguntas 1 y 2)
Con `node scripts/runElectron.mjs dev --remote-debugging-port=9222`, `WAVES_DEBUG_API=1`,
`scripts/driveApp.mjs` y una segunda instancia con `WAVES_USER_DATA_DIRECTORY`:
- [ ] (a) PKCE **sin secreto** con el client id del proyecto y la segunda cuenta TIDAL. Si falla,
  se para para decidir (A o seguir como hoy).
- [ ] (b) ¿Límite por client id o por usuario?
  - Cada cuenta sola a 1, 2 y 4 req/s sobre `/searchResults`; después las dos a la vez a 2 req/s.
  - Se anotan los éxitos, los 429 y sus cabeceras.
- [ ] (c) ¿Los mixes de Inicio dan 404? (d) Tamaño de página por defecto de los endpoints sin
  `page[size]`.
- [ ] Resultados aquí y en `AGENTS.md`.

### Fase 2 — Dieta de peticiones (no depende de nada; se empieza por aquí)
- [ ] `src/lib/queryClient.ts`: `retry` 0/1, y `refetchOnWindowFocus` y `refetchOnReconnect` a `false`.
- [ ] `tidalApiClient.ts`:
  - Limitador por usuario (token bucket de unas 1–2 req/s con ráfaga de 5, lógica pura con test).
  - Jitter sobre `Retry-After`.
  - Retroceso ante el 403 anti-abuso.
  - Contador de peticiones en `main.log`.
- [ ] Refresco *single-flight* en `auth.ts` y `webSessionAuth.ts`:
  - Un refresh token muerto cuenta como sesión cerrada, con un aviso claro.
  - `forgetAccountCountry()` también al cerrar la sesión web.
- [ ] `metadataCache.ts`, refresco incremental:
  - Se salta si `refreshedAt` tiene menos de unas 12 h.
  - Solo recorre las listas con `lastModifiedAt` cambiado.
  - Recorre los favoritos desde el más reciente hasta encontrar un id conocido.
  - Solo pide los ids que faltan.
  - Un refresco completo semanal (decisión con test).
- [ ] No volver a leer lo mismo:
  - Ids de favoritos sacados de la copia local.
  - Enriquecimiento guardado.
  - Metadatos de la cola guardados.
  - Filas de Inicio con `staleTime` de horas.
  - Búsqueda: `staleTime`, y álbumes, artistas y listas solo se piden al verlos.
- [ ] Medición: peticiones por arranque en `main.log`, antes y después. Objetivo: típico < 40,
  intensivo con copia local < 70.

### Fase 3 — Login unificado (si pasa la Fase 1a)
- [ ] `DEFAULT_TIDAL_CLIENT_ID` en `validation.ts`; `auth.ts` hace el intercambio y el refresco sin
  Basic auth cuando no hay secreto. `resolveTidalAppCredentials` resuelve en este orden: `.env`,
  credenciales propias, id del proyecto (con test).
- [ ] Una sola pantalla "Iniciar sesión con TIDAL" (`LoginView.tsx`, `sessionStore.ts`):
  1. Primero la sesión web (`persist:tidal-web`).
  2. Después el consentimiento de la app del proyecto. Se prueba si sale en un clic dentro de la
     misma partición; si no, se usa el navegador del sistema como hoy.
- [ ] `App.tsx` exige las dos sesiones; desaparece "Conectar reproducción" de Ajustes como paso
  aparte. `useLogout.ts` cierra las dos.
- [ ] Fuera el formulario de credenciales del primer arranque; `TidalAppSection.tsx` pasa a
  "Avanzado: usar mi propio client id".
- [ ] Docs: `AGENTS.md`, README, `.env.example`.
  - `AGENTS.md` cambia "own developer app" y "no shared credentials" por el client id público del
    proyecto, compartido.
  - También el runbook del redirect.

### Fase 4 — Conteos por eventos (respuesta 4)
- [ ] Migración en `databaseSchema.ts`:
  - `play_events (event_id, track_id, device_id, played_at)`: cada reproducción contada es un
    evento.
  - `legacy_play_counts (device_id, track_id, play_count, last_played_at, shared)`: los conteos
    anteriores a la migración. `shared` = el equipo sincronizaba con Turso.
  - `track_plays` se queda como caché de totales (`play_count`, `last_played_at`, `baseline_count`),
    para que smart shuffle, top played y favoritos no cambien.
- [ ] Total de una pista = eventos + suma de los `legacy` no compartidos + máximo de los `legacy`
  compartidos (lógica pura en `playSync.ts`, con tests).
- [ ] `device_id` (UUID) en `settings.ini`. `baseline_count` sigue siendo local.
- [ ] `tursoSync.ts` pasa a subir y bajar eventos y filas legacy (tablas remotas nuevas; las
  antiguas no se tocan).
- [ ] Tests: eventos de dos equipos sin conexión se suman; un equipo que vuelve tras un tiempo fuera
  suma sus eventos; legacy no compartido se suma y compartido toma el máximo; la migración.

### Fase 5 — Google Drive `appDataFolder` (necesita la pregunta 3)
- [ ] `googleDriveSync.ts`:
  - OAuth del cliente "Desktop" de Google con PKCE y loopback, en el navegador del sistema (Google
    no permite ventanas embebidas).
  - Tokens en `app-secrets`.
  - Cada equipo escribe solo `devices/<deviceId>.json.gz` (`node:zlib`) y lee y fusiona los de los
    demás.
  - Sube agrupado cada pocos minutos y al cerrar; sondea los demás periódicamente.
  - Sin dependencias npm nuevas.
- [ ] Interfaz `PlaySyncBackend`, extraída de `tursoSync.ts`: un solo backend activo a la vez
  (Google Drive, Turso avanzado o ninguno).
- [ ] IPC `sync:google-connect` y `sync:google-disconnect` con `handleTrusted`, validación y tipos.
  "Desconectar" ofrece borrar también los datos de Drive.
- [ ] `CloudSyncSection.tsx`: botón "Continuar con Google" y estado; Turso pasa a "Avanzado".
- [ ] `docs/` (GitHub Pages): página de inicio y política de privacidad.

## Verificación
- `source ~/.nvm/nvm.sh && nvm exec 22 npm run verify` en cada fase.
- Fase 3: perfil limpio, un único login, FULL, favoritos, listas, like, añadir a lista y cerrar
  sesión; repetir con la segunda cuenta.
- Fase 4: dos perfiles que escuchan la misma pista sin conexión y luego sincronizan dan la suma de
  sus eventos.
- Fase 5: dos perfiles con la misma cuenta de Google convergen; desconectar borra los tokens.
- `npm run package:linux` y arranque del AppImage con un perfil limpio.

## Preguntas abiertas
1. **App del proyecto en el TIDAL Dashboard.** La registras tú con tu cuenta. Configuración:
   - Redirect exacto `http://127.0.0.1:8899/tidal-callback`.
   - Los mismos scopes que hoy: `user.read`, `collection.read`, `collection.write`,
     `playlists.read`, `playlists.write`, `playback`, `search.read`.
   - Nombre sugerido: "Waves Desktop".

   Me pasas el client id (es público); el secreto no hace falta y no debe ir al repo. *Recomendado:* una app nueva solo para esto, no la que usas hoy en tu `.env`, para que la prueba (b) compare dos client ids.

   Respuesta: la nueva app se llama `Waves` a secas, este es el clientID: MVzpP0BKuIlpLtVG


2. **Segunda cuenta TIDAL para las pruebas** (un familiar, o una cuenta de prueba con suscripción).
   Sin ella no se puede comprobar ni que la app acepte otras cuentas ni cómo cuenta la cuota.
   *Recomendado:* una cuenta real distinta de la tuya.

   Respuesta: tengo un plan familiar, se puede usar una de las cuentas anidadas a la mia? En caso afirmativo, usare una del plan familiar, en caso contrario, olvida esa prueba por ahora

3. **Proyecto de Google Cloud y páginas.** *Recomendado:*
   - Yo redacto `docs/index.html` y `docs/privacy.html`.
   - Tú activas GitHub Pages (Settings → Pages → `main` / `docs`) y creas el proyecto en Google Cloud:
     - Pantalla de consentimiento "External", nombre "Waves Desktop", con las URLs de Pages.
     - Solo el scope `drive.appdata`.
     - Cliente OAuth de tipo "Desktop app".
     - Publicado, no en "Testing".

   Me pasas el client id. El "secret" de los clientes de escritorio no es confidencial según
   Google, pero lo trataremos igual que el de TIDAL: si el intercambio funciona sin él, no se
   incluye.

   Respuesta: ya active las pages en el repo de GH en la carpeta que me indicaste, dio error de deploy, supongo que porque no existen archivos o paginas validas en esa carpeta, tu haz las paginas y al final del desarrollo indicame como crear el proyecto en Google Cloud, tipo de proyecto, que necesitas, etc.

4. **Conteos existentes al migrar a contadores por dispositivo.** *Recomendado:* se conservan como un dispositivo `legacy` congelado (el total no cambia). Para no duplicarlos entre equipos, en Turso se toma el máximo de los `legacy` y en Drive el `legacy` lo sube el primer equipo.

   Respuesta: Si el contador estaba apagado y el usuario lo utilizaba asi, quiere decir que el conteo es individual de cada dispositivo, por tanto, al migrar a conteo por dispositivo, se suman todos los conteos de cada dispositivo, ahora bien, supongo que el conteo se hace por evento y no por acumulacion (es decir, cada vez que se reproduce una cancion, se suma un evento a la BD, en vez de aumentar un contador, de no hacerse asi, hazlo asi). Esto quiere decir, que aunque un dispositivo se saque por un tiempo de la sincronizacion, al volver, los conteos registrados en ese tiempo seran diferentes a los conteos sincronizados de otros dispositivos, por tanto, integrarlos en el conteo global no deberia ser tan dificil y se sumaran a los conteos sincronizados.

5. **Versión.** *Recomendado:* esta fase sale como `0.7.0` y hace de prueba real del updater
   (Windows nsis + AppImage). La Phase 11 va en la siguiente versión. Alternativa: sacar antes la Fase 2 sola como `0.6.1`.

   Respuesta: Si, al ser un avance mas grande, se publicara como 0.7.

## Pendiente heredado (de la sesión de la Phase 11, sin empezar)
- [ ] Si falta: `npm run release:win` en el PC con Windows y publicar el borrador `v0.6.0`.
- [ ] Instalar la 0.6.0 a mano (Windows encima de la 0.5.1; AppImage en Linux), para que la próxima
  versión pruebe el updater.
- [x] Probar "Change location…" de la carpeta de datos desde la AppImage (0.6.0, 2026-11-30): los
  archivos se movieron bien, pero la app no volvió a abrir ("Cannot mount AppImage, please check
  your FUSE setup"). Causa: `app.relaunch()` arranca el relauncher de Chromium con
  `PR_SET_NO_NEW_PRIVS` y el `fusermount` setuid no puede montar (reproducido con
  `setpriv --no-new-privs`; el proceso principal tiene NoNewPrivs=0). Arreglado en 0.7.0: un `sh`
  lanzado desde el proceso principal espera a que este termine y arranca `$APPIMAGE`. También se
  evita el rechazo sin manejar de la copia local cuando la BD se cierra a mitad de un refresco.
- [ ] Repetir "Change location…" con la AppImage 0.7.0.

## Hecho (2026-11-28, sin commit; `npm run verify` verde, 329 tests)
- Fase 2, menos peticiones a TIDAL:
  - `requestRateLimiter.ts`: limitador por sesión con carril interactivo y de fondo, jitter, pausa
    ante 429 y ante el 403 anti-bots, y contador de peticiones en el log.
  - `queryRetry.ts` y `queryClient` sin refetch por foco.
  - Refresco de tokens de uno en uno en las dos sesiones, con `session:ended`.
  - `responseCache.ts`: filas de Inicio (12 h) y feed de lanzamientos (6 h), con forzado desde
    el botón Refresh.
  - `trackDetailsCache.ts`: pistas por id durante 3 días.
  - Ids de favoritos servidos desde la copia local.
  - Copia local incremental (`cacheRefreshPlan.ts`).
  - Búsqueda: `staleTime` de 10 min y debounce de 500 ms.
- Fase 3, código del login unificado:
  - `DEFAULT_TIDAL_CLIENT_ID` y secreto opcional.
  - La ventana de autorización de la app va en la partición web.
  - Pantalla única "Sign in with TIDAL".
  - Ajustes: "TIDAL developer app" como opción avanzada; fuera "Connect playback".
- Fase 4: conteos por eventos (`play_events`, `legacy_play_counts`, `sync_state`), migración
  `preparePlayCounts` y Turso con tablas nuevas que lee la antigua como `turso-v1`.
- Fase 5, código de Drive:
  - `googleAuth.ts`, `googleDrive.ts`, `googleDriveSync.ts`, `playSyncFile.ts` y el coordinador
    `playCountSync.ts`.
  - UI "Continue with Google" con Turso como opción avanzada.
  - `docs/` (inicio, privacidad).
  - `GOOGLE_CLIENT_ID` puesto en `googleAuth.ts`; el secreto se compila desde `.env`.
- `AGENTS.md` actualizado (todas las secciones afectadas).
- Forks (2026-11-30): el client id de Google también se compila desde `WAVES_GOOGLE_CLIENT_ID` (vacío = el
  de Waves); README "Your own build or fork" explica qué cambiar (TIDAL, Google, `publish`, `docs/`).

## Pruebas en vivo (2026-11-28, perfiles aparte con `WAVES_USER_DATA_DIRECTORY`, sin tocar la AppImage)
- **Fase 1a ✅:** la app `Waves` (`MVzpP0BKuIlpLtVG`) acepta otra cuenta (la del plan familiar) **sin
  secreto**. TIDAL mostró `user-grant` en la misma ventana tras el login web, y la reproducción
  salió en LOSSLESS / HI_RES_LOSSLESS.
- **Fase 1b ✅ el límite es por client id:**

  | Prueba (2 peticiones/s por instancia durante 60 s) | 429 | Duración |
  |---|---|---|
  | Cada cuenta sola | 0 | 60 s |
  | Dos cuentas a la vez con `Waves` | 41 | 156 s |
  | Misma IP, una cuenta con `Waves` y otra con el cliente web | 0 | 60 s |

  Todas las copias comparten unas 2-3 peticiones por segundo: el peor caso del informe (unas
  decenas de usuarios navegando a la vez; escuchar no cuenta).
- **Fase 1c:** los mixes de Inicio llegan vacíos (`myMixes`/`discoveryMixes` → []).
- **Arranque:** 2-3 peticiones a la app en los primeros 2 minutos con Inicio guardado en disco.
- **Google:**
  - El `client_secret` es obligatorio ("client_secret is missing") y se compila desde `.env`
    (`WAVES_GOOGLE_CLIENT_SECRET`).
  - Al conectar, el equipo subió su archivo; un segundo perfil lo leyó (`read 1 new plays`).
- **Migración** sobre una copia de la BD real: 440 reproducciones antes y después, 368 filas legacy.
- **Fallo encontrado y arreglado:** `useMediaSession` tiraba la ventana al cambiar de canción
  (posición > duración).

## Hecho (2026-11-30)
- Fork/build propia: `WAVES_GOOGLE_CLIENT_ID` en build, mensaje en Ajustes cuando falta el cliente,
  README "Your own build or fork", `.env.example`, `AGENTS.md`.
- Reinicio de la AppImage tras mover la carpeta de datos (ver "Pendiente heredado"), en
  `appDataLocation.ts`; guarda en `metadataCache.publish` si la BD ya está cerrada.
- `npm run verify` verde (35 archivos, 329 tests); commit, tag `v0.7.0`, push y `release:linux` al
  borrador con las notas de `Waves Desktop v0.7.md`.

## Pendiente / próximos pasos
- [x] README.md y `.env.example`.
- [x] Pruebas en vivo (ver arriba) y proyecto de Google Cloud (client id en `googleAuth.ts`,
  secreto en `.env`).
- [x] Commit y push (GitHub Pages publica `docs/`, que el consentimiento de Google enlaza).
- [ ] Windows: añadir `WAVES_GOOGLE_CLIENT_SECRET` al `.env` del PC, `git pull`, `npm run
  release:win` (sube al mismo borrador `v0.7.0`) y publicar el borrador a mano.
- [ ] Comprobar que Google Auth Platform → Audience dice "In production" y que las páginas de
  `docs/` cargan en GitHub Pages.
- [ ] Prueba real del updater: 0.6.0 instalada (nsis y AppImage) → ofrece la 0.7.0.
- [ ] Repetir "Change location…" con la AppImage 0.7.0 (perfil de prueba con
  `WAVES_USER_DATA_DIRECTORY`).
- [ ] Criterio de aceptación con la build empaquetada y perfil limpio (las pruebas fueron con
  `npm run dev` y perfiles aparte).
- [ ] Pregunta abierta: qué hacer con el límite por client id. *Recomendado:* seguir así, porque
  para pocos usuarios basta, y pedir a TIDAL el modo de producción en paralelo.

## Estado del repo
- `main` con el commit "Make Waves plug and play with one TIDAL sign-in and Google Drive sync" y
  el tag `v0.7.0`, en GitHub. Sin seguimiento: `Waves Desktop v0.5.md` y `Waves Desktop v0.7.md`
  (notas de release locales).
