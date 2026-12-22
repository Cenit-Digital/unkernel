# Visor de máquinas

El escritorio web de [unkernel](https://github.com/pithings/unkernel) (gestor de ventanas, ventanas y tema KDE) con la pantalla de máquinas remotas
en sus ventanas, en directo y **solo para mirar**. Aquí no arranca ningún kernel: las máquinas están en un servidor.

## Ramas

| Rama | Qué es |
| --- | --- |
| `main` | Copia exacta de `pithings/unkernel`. No se toca: se sincroniza sola cada día. |
| `cenit` | `main` más esta carpeta. Cada actualización de `main` se fusiona aquí sola si compila y pasa las pruebas. |

La página importa su código desde `../web/src` sin copiarlo ni modificarlo, así que las mejoras de unkernel entran sin conflictos. Lo propio está en
`src/`: el lienzo (`pantalla.js`, con noVNC), las ventanas (`maquinas.ts`) y el panel en español (`Escritorio.tsx`, `Titulo.tsx`, `tema.ts`).

## Uso

```sh
npm ci
npm run build                                   # dist/
npm test                                        # con Chrome; otro navegador: CHROMIUM=/ruta
node prueba/servidor.mjs                        # http://127.0.0.1:18090 con máquinas simuladas
MAQUINAS=mia=127.0.0.1:5977 node prueba/servidor.mjs
```

## Lo que pide al servidor

- `GET /api/maquinas` → `{ "maquinas": [{ "id", "nombre" }], "sesiones": true }`.
- `GET /api/maquinas/<id>/pantalla` → el flujo RFB de esa máquina, ya negociado por el servidor (bytes de bajada; el navegador no manda nada).
- `GET /api/maquinas/<id>/video` → solo si la máquina trae `"video": true`: su escritorio en H.264 (el formato está en `src/video-hilo.js`), que descodifica el navegador. Si falla, la ventana usa `/pantalla`.
- `/sesiones/` → la página de órdenes grabadas, si `sesiones` es cierto.

## Licencias

unkernel es GPL-2.0, y su carpeta `web/` es MIT; lo de esta carpeta, también MIT. El tema KDE lleva recursos de KDE con las suyas:
[`web/src/themes/kde/NOTICE.md`](../web/src/themes/kde/NOTICE.md). Las de los paquetes incluidos salen en `dist/licencias.md`.
