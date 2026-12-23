# Sesión — Phase 12: estado compartido, control remoto, versiones y portadas animadas

Estado: 📝 plan propuesto el 2026-12-23, sin código. Las preguntas están
respondidas; falta que el usuario dé luz verde. Sale todo en la **0.9.0**.
Sesión anterior: Phase 13 (0.8.1), archivada en `specs/history/2026-12-21-detalles-0.8.1.md`.

## Objetivo
Planificar la Phase 12 completa, menos las recomendaciones al final de una playlist, que quedan
fuera (usuario, 2026-12-23).

## Orden propuesto
| Paso | Qué | Peticiones a la cuota compartida de TIDAL |
|---|---|---|
| 0 | Comprobaciones con la app real | unas 6, una sola vez |
| A | Cola en el control remoto | 0 |
| B | Letras en el control remoto | 0 (usan la sesión web) |
| C | Portadas animadas | 0 (vienen en respuestas que ya se piden) |
| D | Versiones explícita y limpia | 0 en la página del artista; 1 o 2 por álbum, solo al pulsar |
| E | Compartir la configuración | 0 (Google Drive o Turso) |
| F | Compartir la cola | 0 |

A, B, C y D no dependen entre sí. F usa la base que crea E.

## Hallazgos (2026-12-23)

### Portadas animadas: viables y sin peticiones nuevas
- Un álbum con portada animada trae **dos** artworks en `coverArt`: uno `IMAGE` (jpg) y otro
  `VIDEO` (mp4). Lo comprobó otro cliente de TIDAL con respuestas reales
  (https://github.com/fezzik-the-giant/riptide/pull/80). Waves ya pide `coverArt`, así que el
  video debería llegar en las respuestas actuales.
- **Riesgo que ya existe:** Waves toma el primer artwork sin mirar `mediaType`. Funciona solo
  porque TIDAL pone antes la imagen. En ese cliente, un código parecido dejó canciones sin portada.
- No son GIF: son mp4 H.264 cuadrados. Medido en "Take Me Back To Eden" de Sleep Token (álbum
  `294827138`): 8,9 s, 25 fps y sin pista de audio.

  | Tamaño | Peso |
  |---|---|
  | 320 px | 70 KB |
  | 640 px | 227 KB |
  | 1280 px | 1 MB |
- La CSP de la app ya permite el video (`media-src https:`).
- **Sin comprobar:** la respuesta v2 con el token de Waves y que el Electron de castlabs reproduzca
  H.264 en una etiqueta `<video>` en Linux y Windows.

### Versiones explícita y limpia: viables, pero hay que emparejarlas
- La API no las relaciona. Se revisaron la copia del repo (1.10.25) y la especificación publicada
  (2026.12.22.1): ninguna tiene una relación de "otras versiones".
- Son álbumes distintos con el mismo título. En la búsqueda de tidal.com, *GNX* de Kendrick Lamar
  aparece con tres ids, todos con `version` vacío y la misma fecha:

  | Álbum | Edición | Canción "gnx" |
  |---|---|---|
  | `401317276` | Lossless / HiRes | explícita |
  | `401677110` | Dolby Atmos | explícita |
  | `402142408` | Dolby Atmos | limpia |
- Por eso el emparejamiento tiene que mirar también `mediaTags`: si no, una edición Atmos pasaría
  por "la otra versión".
- El **ISRC no sirve** para unirlas: "gnx" tiene uno distinto en cada álbum.
- `explicit` por canción tampoco basta: "luther" no es explícita dentro del álbum explícito. Se usa
  el `explicit` del álbum.
- La búsqueda v2 acepta `explicitFilter=EXCLUDE`, útil para encontrar la limpia cuando la búsqueda
  normal solo devuelve la explícita.
- **Sin comprobar:** qué devuelven la búsqueda y la lista de álbumes del artista de la v2 con el
  token de Waves. tidal.com usa otra API interna y su lista de álbumes muestra un solo *GNX*.

### Compartir estado
- `settings.ini` no guarda cuándo cambió cada valor; hace falta para saber cuál es el más reciente.
- La cola guardada son hasta 500 ids y no incluye la posición dentro de la canción. Pedir 500
  canciones a TIDAL son 25 peticiones, así que la copia compartida debe llevar título, artistas,
  álbum, portada y duración.
- El permiso de Google (`drive.appdata`) ya cubre los archivos nuevos: nadie tiene que volver a
  conectar su cuenta.
- La política de privacidad (`docs/privacy.html`) solo habla de conteos. Hay que actualizarla antes
  de publicar, porque Drive pasaría a guardar también ajustes y cola.

## Plan

### 0. Comprobaciones con la app real
Con `WAVES_DEBUG_API=1` y `debug:api-get`, sin escribir código de producto:
- [ ] `coverArt` del álbum `294827138`: dos artworks, con `mediaType` y tamaños.
- [ ] Un mp4 de portada en un `<video>`, en Linux y en Windows.
- [ ] Búsqueda "GNX Kendrick Lamar" con y sin `explicitFilter=EXCLUDE`, y los álbumes del artista:
  qué ediciones aparecen, y sus `explicit`, `mediaTags`, `numberOfItems` y `barcodeId`.

Si la búsqueda no devuelve las dos versiones, D se queda solo con la página del artista o se
descarta. Se decide con esos datos.

### A. Cola en el control remoto
- [ ] Mensaje nuevo `queue_sync`, separado de `state_sync`: la canción actual, las 10 anteriores y
  las 25 siguientes, con el total de la cola. Unos 9 KB.
- [ ] Se manda al conectar un teléfono y cuando cambia la cola o la canción, nunca con la posición.
- [ ] Desde el teléfono: tocar una canción para reproducirla, ponerla a continuación y quitarla.
- [ ] Cada orden lleva la posición **y** el id de la canción. Si ya no coinciden porque la cola
  cambió, no se hace nada y se reenvía la cola.
- [ ] Validación y límites en `remoteProtocol.ts`, con tests.

### B. Letras en el control remoto
- [ ] El teléfono las pide al abrir su pestaña de letras, así no se piden si nadie las mira.
- [ ] Mensaje `lyrics_sync`, una vez por canción, con el id para descartar las que lleguen tarde.
- [ ] El teléfono las sincroniza con su propia posición. Tocar una línea salta a ella y, al
  desplazarse a mano, dejan de seguir hasta pulsar "Sync", como en el escritorio.
- [ ] Sin letra sincronizada, se muestra el texto; sin letra, un aviso.

### C. Portadas animadas
- [ ] `artworkFileHref` elige solo artworks `IMAGE`. Un campo nuevo, `animatedCover`, toma el de
  `VIDEO` a 640 px. Tests con los dos órdenes.
- [ ] `AnimatedCover`: video sin sonido y en bucle sobre la imagen fija. Si falla, queda la imagen.
- [ ] Dónde: Now playing y la cabecera del álbum. Fuera de listas y cuadrículas, por peso y CPU.
- [ ] Se detiene con la ventana oculta o en la bandeja y con la música en pausa (Now playing), y
  respeta "reducir movimiento" del sistema. `backgroundThrottling` está apagado, así que hay que
  pararlo a mano.
- [ ] Ajuste "Animated covers" en Basic, encendido por defecto.
- [ ] Las canciones ya guardadas en la copia local no traen el video hasta que se refrescan;
  mientras tanto muestran la imagen.

### D. Versiones explícita y limpia
- [ ] `albumVersions.ts` (puro, con tests). Dos álbumes son versiones si coinciden el artista
  principal, el título normalizado y el número de canciones, y difieren en `explicit`. Se quitan
  del título solo marcas como "(Explicit)" o "[Clean]"; "Deluxe" o "Remastered" son otra edición.
- [ ] Si hay varias candidatas, se prefiere la de los mismos `mediaTags` y se rotula la Atmos.
- [ ] Página del álbum: botón "Other versions". Busca al pulsarlo (1 petición, y otra con
  `EXCLUDE` si falta la limpia) y guarda el resultado 7 días en `cached_responses`.
- [ ] Página del artista: si las dos versiones ya están en la lista cargada, cada una enlaza a la
  otra sin peticiones. No se oculta ninguna.

### E. Compartir la configuración
- [ ] `settingsSync.ts` (puro, con tests) y un servicio que reutiliza `DriveStorage` y el cliente de
  Turso, aparte del de conteos: un fallo aquí no debe parar los conteos.
- [ ] **Se comparte** (lista cerrada; una clave nueva no se comparte hasta añadirla):
  - tema y columna Plays;
  - smart shuffle, normalizar volumen y segundos para contar un play;
  - límite y días de Favorites;
  - orden de la biblioteca y de cada lista (`trackSort.*`).
- [ ] **Se queda en cada equipo:** volumen, control remoto, barra lateral, cerrar la ventana, copia
  local, versiones beta y animación de portadas.
- [ ] Cada valor guarda su fecha de cambio. Google Drive: un archivo por equipo
  (`waves-state-<equipo>.json.gz`), y cada equipo escribe solo el suyo. Turso: una tabla con una
  fila por ajuste.
- [ ] Primera vez: el primer equipo sube los suyos y los demás los adoptan, salvo lo que cambien
  después.
- [ ] Se sincroniza al abrir, al volver a la ventana, cada 15 min y poco después de un cambio.
- [ ] "Desconectar y borrar" también borra los archivos nuevos. Interruptor en Avanzado.
- [ ] Actualizar `docs/privacy.html`, `docs/index.html` y `AGENTS.md`.

### F. Compartir la cola
- [ ] Cada equipo guarda su última cola: hasta 500 canciones con sus datos básicos, el orden sin
  shuffle, la canción, la posición, shuffle, repeat y de dónde sonaba.
- [ ] Se sube al pausar, al cerrar, al cambiar la cola y, mientras suena, como mucho una vez por
  minuto. No es control en directo: puede haber hasta un minuto de diferencia.
- [ ] Al abrir Waves o volver a la ventana, si otro equipo tiene una cola más reciente y aquí no
  suena nada, aparece "Continue from <equipo>" con la canción y el minuto. Aceptarlo carga la cola
  en pausa en ese punto.
- [ ] La cola local no se sube solo por restaurarse al abrir; si no, abrir un equipo taparía la del
  otro.
- [ ] Nombre del equipo: el del sistema, editable en Ajustes.

### Cierre
- [ ] `npm run verify`, prueba en la app (dos perfiles con `WAVES_USER_DATA_DIRECTORY` para E y F) y
  con un teléfono real para A y B.
- [ ] Versión 0.9.0 y sus notas.

## Preguntas (respondidas el 2026-12-23)

1. **Cola, si otro equipo tiene una más reciente:** ¿preguntar o cambiarla sola?
   *Recomendado:* preguntar con "Continue from…", para no perder la cola que tenías aquí.
   Respuesta: preguntar antes de cambiarla (usuario, 2026-12-23).
2. **Configuración, si dos equipos cambian algo a la vez:** ¿qué valor queda?
   *Recomendado:* el último cambio de cada ajuste. Dos ajustes distintos no chocan. Depende de que
   los relojes de los equipos estén en hora.
   Respuesta: el último cambio de cada ajuste (usuario, 2026-12-23).
3. **Versiones de lanzamiento:** ¿todo junto o en dos?
   *Recomendado:* 0.9.0 con A, B, C y D, y 0.10.0 con E y F, que tocan datos guardados y necesitan
   probarse en dos equipos.
   Respuesta: todo junto en la 0.9.0 (usuario, 2026-12-23).

## Pendiente heredado de la 0.8.1 (lo comprueba el usuario)
- [ ] **Windows, pausa al cambiar de canción:** con la 0.8.1 instalada, dejar que varias canciones
  pasen solas a la siguiente y ver que ninguna se queda en pausa. En `main.log`:
  - "paused … by itself": Waves detectó la pausa y reanudó la canción.
  - "system media controls sent …": la orden llegó de los controles multimedia de Windows, que es
    la causa que se sospecha.
- [ ] **Control remoto, portada grande:** abrirlo en el teléfono y ver que la portada de la canción
  actual carga y se ve nítida.
