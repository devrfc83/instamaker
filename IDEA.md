# InstaMaker: idea y arquitectura

## Qué es

InstaMaker es una aplicación local para crear posts de Instagram ilustrados con
Gemini, sin escribir código ni editar archivos YAML. Corre en el computador de
cada usuaria y se abre en el navegador, en `localhost`.

Todo pertenece a un **proyecto**. Cada proyecto define su propia marca: estilo
de arte, personajes, escenarios, artefactos, carcasa (logo, colores, texto) y
posts. Una misma instalación puede tener varios proyectos.

## Flujo de uso

1. **Ajustes:** se guarda la clave de Gemini y se fija un tope mensual de
   generaciones.
2. **Proyecto:** se crea con un nombre y un estilo de arte, o se importa desde
   un `.zip`.
3. **Biblioteca:** se agregan personajes, escenarios y artefactos. Cada uno se
   sube como imagen o se genera con Gemini a partir de una descripción.
4. **Post:** se eligen personajes, escenario y artefactos con clics, se escribe
   la escena y el texto, y se revisa el prompt final.
5. **Generación:** Gemini dibuja la ilustración. Se pueden generar varias y
   elegir la mejor.
6. **Carcasa:** la ilustración se monta en un lienzo de 1080×1350 con el texto y
   la marca del proyecto. El texto se dibuja con fuentes vectoriales, así que
   sale idéntico en cualquier computador.
7. **Descarga:** el PNG final, o sólo la ilustración.

Alcance: sólo imágenes estáticas. Ilustración y texto de la carcasa son capas
separadas; el texto dentro de la ilustración depende de Gemini.

## Arquitectura

```
 navegador (React)  ──HTTP/JSON──  servidor (Express, 127.0.0.1)  ──HTTPS──  API de Gemini
                                     │
                                     ├── SQLite (node:sqlite): data/instamaker.db
                                     └── disco: data/proyectos/<slug>/...
```

- **Cliente:** React 19 + Vite 8 + Tailwind v4 + lucide-react. Consume la API;
  no tiene lógica de negocio. Las fuentes de la interfaz (Figtree y Bricolage
  Grotesque) van incluidas por `@fontsource`.
- **Servidor:** Express 5 en `server/app.js`. Escucha sólo en `127.0.0.1`.
  Rechaza `Host` y `Origin` ajenos, para que otras páginas web no puedan usar la
  API.
- **Base de datos:** `node:sqlite`, sin módulos nativos que compilar. Tablas:
  `estilos`, `proyectos`, `recursos` (personaje, escenario o artefacto),
  `posts`, `post_recursos`, `generaciones`, `usos` (para el tope mensual) y
  `ajustes` (clave de Gemini, modelo y tope).
- **Imágenes:** en disco, bajo
  `data/proyectos/<slug>/{personajes,escenarios,artefactos,generaciones,finales}/`.
  La base sólo guarda nombres de archivo.

### Módulos del servidor

- `server/app.js`: Rutas de la API y orquestación (generar, montar, importar,
  exportar).
- `server/db.js`: Esquema, migraciones y transacciones. Siembra los estilos
  integrados.
- `server/almacen.js`: Rutas de archivos por proyecto y guardado de imágenes
  (PNG o JPEG).
- `server/prompt.js`: Construye el prompt de cada post y de cada recurso a
  partir del estilo.
- `server/gemini.js`: Llamada a la API de Gemini, referencias de imagen y
  mensajes de error en español.
- `server/normalizar.js`: Estandariza personajes y artefactos a PNG de 1024×1024
  con fondo transparente.
- `server/carcasa.js`: Monta la carcasa con `sharp` y dibuja el texto con
  `opentype.js`.
- `server/estilos.js`: Estilos integrados y la carcasa base.
- `server/transferir.js`, `server/zip.js`: Exporta e importa proyectos completos
  en `.zip`, sin la clave de Gemini.
- `server/util.js`: Validación, normalización de nombres y tipos de recurso.

### Decisiones de diseño

- **Estandarización de recursos:** todo personaje y artefacto queda en PNG
  transparente de 1024×1024. Así, los personajes tienen la misma escala y la
  misma línea base. Se normaliza al guardar, también cuando Gemini devuelve
  JPEG.
- **Referencias de estilo:** al generar un recurso o un post se adjuntan como
  referencia las imágenes de recursos existentes, para mantener la coherencia
  del proyecto.
- **Prompts en español:** el prompt y los estilos integrados están en
  castellano.
- **Llamadas a Gemini en cola:** se hacen de una en una para no saturar la
  cuenta. Los errores (créditos agotados, clave rechazada, cuota) se traducen a
  mensajes claros.
- **Tope mensual:** se cuenta en `usos` y bloquea nuevas generaciones al
  alcanzarlo.
- **Exportación:** el `.zip` contiene la base del proyecto (sin la clave, el
  modelo ni el tope) y sus imágenes. Al importar siempre se crea un proyecto
  nuevo.

### Pruebas

`npm test` ejecuta `node --test` sobre `test/`:

- `api.test.js`: flujo completo contra un Gemini simulado, errores, tope
  mensual, carcasa y seguridad de `Host`/`Origin`.
- `normalizar.test.js`: estandarización de imágenes y nombres para mostrar.
- `transferir.test.js`: ida y vuelta del `.zip`, archivos dañados y rutas
  peligrosas, exportación e importación por la API.

Ninguna prueba llama a Gemini ni usa una clave real.
