# Sesión actual — sin sesión abierta

Estado: ⏳ por empezar (abrir con `/flujo:inicio`).
Sesión anterior: Phase 13 (0.8.1), archivada en `specs/history/2026-12-21-detalles-0.8.1.md`.

## Objetivo
Por decidir con el usuario. La Phase 12 (`ROADMAP.md`) sigue aplazada y sin versión.

## Pendiente heredado de la 0.8.1 (lo comprueba el usuario)
- [ ] **Windows, pausa al cambiar de canción:** con la 0.8.1 instalada, dejar que varias canciones
  pasen solas a la siguiente y ver que ninguna se queda en pausa. En `main.log`:
  - "paused … by itself": Waves detectó la pausa y reanudó la canción.
  - "system media controls sent …": la orden llegó de los controles multimedia de Windows, que es
    la causa que se sospecha.
- [ ] **Control remoto, portada grande:** abrirlo en el teléfono y ver que la portada de la canción
  actual carga y se ve nítida.
