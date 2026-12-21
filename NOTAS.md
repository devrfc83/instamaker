# Notas de desarrollo

Registro de decisiones, historial, pendientes y puntos sin verificar. La
descripción del producto y de la arquitectura está en [IDEA.md](IDEA.md); la
instalación, en [INSTALL.md](INSTALL.md).

## Historial

1. **Prototipo inicial:** Vite + Express + SQLite, con la migración del proyecto
   Sea Dragon desde los scripts Python anteriores (`generar_post.py`,
   `nuevo_*.py`, `posts.yaml`).
2. **Generación y editor:** constructor de prompt en el servidor, llamada a
   Gemini, historial de generaciones y manejo de errores.
3. **Carcasa con `sharp`:** montaje propio, comparado contra la carcasa Pillow
   de los scripts Python (diferencia media de 0,36/255).
4. **Retiro de Python:** se eliminaron los scripts `generar_post.py`,
   `nuevo_personaje.py`, `nuevo_escenario.py` y `nuevo_artefacto.py`, junto con
   la prueba de paridad y el script de migración. Copia de respaldo fuera del
   repositorio.
5. **Interfaz nueva:** paleta blanca, rosa y amarilla; iconos con lucide-react;
   fuentes locales.
6. **Recursos estandarizados:** personajes y artefactos a PNG transparente de
   1024×1024; campo «Nombre para mostrar».
7. **Clave bloqueada y transferencia:** la clave de Gemini aparece bloqueada en
   Ajustes, para que el gestor de contraseñas no la rellene. Exportación e
   importación de proyectos en `.zip`.
8. **Genérico:** se quitaron el estilo y la carcasa de Sea Dragon y los ejemplos
   de proyectos concretos. Las fuentes de la carcasa pasaron de `fonts/` a
   `@fontsource`.
9. **Modelo y límites:** el modelo por defecto pasó de `gemini-nano-banana-2.1`
   a `gemini-nano-banana-3`, porque el anterior ya no está disponible en la
   cuenta. Se documentó el límite de 500 MB para importar.

## Decisiones tomadas

- **Sólo local:** la app escucha en `127.0.0.1` y no tiene login. Está pensada
  para un computador por usuaria.
- **Clave de Gemini en la base:** se guarda en la tabla `ajustes`, en texto
  plano. Está protegida sólo por los permisos del archivo. Alternativa no
  implementada: leerla desde una variable de entorno. Se reescribirá más
  adelante, sin fecha fijada.
- **`node:sqlite`:** en lugar de `better-sqlite3`, para no compilar módulos
  nativos. Requiere Node 22.13 o superior.
- **Versión de Node probada:** Node 26.15.1 (Fedora). Es la versión con la que
  se hacen las pruebas y el uso diario. El mínimo declarado (22.13) no se ha
  probado.
- **Pruebas:** la suite cubre el servidor (API, carcasa, ZIP, normalización). No
  hay pruebas de los componentes de React. Se decidió no añadirlas por ahora;
  la interfaz se revisó a mano.
- **Fuentes WOFF, no WOFF2:** `opentype.js` no lee WOFF2. Se verificó que los
  avances de las fuentes `@fontsource` son idénticos a los de las `.otf`
  anteriores, y que los contornos difieren como máximo en 1 unidad sobre 1000
  por em.
- **Sin Python:** la lógica de los scripts se reescribió en el servidor. No hay
  dependencia de Python en tiempo de ejecución.
- **Sin video ni GIF:** el alcance son imágenes estáticas.
- **Atribución de commits:** cada commit lleva `Co-Authored-By` de Claude y de
  Gemini (Gemini genera las imágenes de los assets).

## Repositorio

- **Remoto principal (`origin`):** el servidor de Sea Dragon.
- **Espejo (`github`):** el repositorio de GitHub ya está configurado como
  remoto. Pendiente: verificar que `origin` y GitHub tienen el mismo código y
  configurar el push mirror en GitHub.
- **Identidad de Git:** `~/.gitconfig` aplica identidades distintas según la
  URL del remoto. No cambiar `user.email` a mano.

## Pendientes

- **Modelo en cada instalación:** si la base de la usuaria ya tiene un modelo
  guardado en `ajustes`, ese valor tiene prioridad sobre el valor por defecto
  del código. Revisarlo en Ajustes.
- **Estilos adicionales:** los estilos específicos de cada proyecto (por
  ejemplo, XQ5NFS y el sitio personal) se crean desde la app, cuando haya
  imágenes de referencia para describirlos.
- **Reescritura de la gestión de la clave:** ver «Clave de Gemini en la base».

## Puntos verificados

- **Interfaz en el navegador:** el candado de la clave, el botón de exportar y
  el de importar funcionan.
- **Gestor de contraseñas:** el bloqueo de la clave funciona con Bitwarden.
- **Instalación y uso:** `npm install`, `npm run serve` y `npm test` funcionan
  en Node 26.

## Puntos sin verificar

- **Límite de importación:** no se ha comprobado qué mensaje ve la usuaria
  cuando un `.zip` supera los 500 MB. El límite está documentado en
  `INSTALL.md`.

## Pruebas

`npm test`: 15 pruebas, todas pasan. Ninguna llama a Gemini; usan un servidor
simulado.
