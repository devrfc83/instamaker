# Instalación y uso diario

InstaMaker corre en tu computador. No necesita internet para abrirse; sólo lo
necesita para que Gemini genere imágenes.

## Requisitos

- **Node.js 22.13 o superior**, versión LTS. Descárgalo
  desde <https://nodejs.org>.
- Comprueba la versión en una terminal:

```sh
node -v
```

Debe mostrar `v22.13.0` o una versión mayor.

- Una **clave de API de Gemini**. Se crea en Google AI Studio.

## Instalación (una sola vez)

1. Copia la carpeta `InstaMaker` a tu directorio personal, de modo que quede en
   `~/InstaMaker/`.
2. Abre una terminal dentro de esa carpeta y ejecuta:

```sh
cd ~/InstaMaker/
npm install
```

`npm install` descarga las dependencias. Sólo hay que hacerlo una vez, o después
de actualizar la aplicación.

## Uso diario

```sh
cd ~/InstaMaker/
npm run serve
```

Luego abre <http://localhost:3000> en el navegador.

Para cerrar la aplicación, vuelve a la terminal y presiona `Ctrl+C`.

La aplicación sólo responde en tu propio computador. No es accesible desde otros
equipos de la red.

## Primer uso

1. Ve a **Ajustes** y pega tu clave de Gemini. Se guarda en este computador y no
   se envía a nadie más que a Google.
2. Crea un proyecto con **Nuevo proyecto**, o importa uno con **Importar
   proyecto (.zip)** en Ajustes.
3. Agrega personajes, escenarios y artefactos en **Biblioteca**.
4. Crea posts en **Posts**.

En Ajustes puedes fijar un **tope mensual** de generaciones. Por defecto son
100; escribe 0 para no poner tope.

## Datos y respaldo

Todo lo que creas queda en la carpeta `data/` dentro de `InstaMaker`: la base de
datos `instamaker.db` y todas las imágenes.

Para hacer un respaldo, cierra la aplicación y copia la carpeta `data/` completa
a otro lugar. Para restaurarla, cópiala de vuelta en el mismo sitio.

Para pasar un proyecto a otra persona, usa **Ajustes → Proyectos → Exportar**.
Se descarga un `.zip` con el proyecto y sus imágenes, sin la clave de Gemini. La
otra persona lo importa desde la misma pantalla.

**Límite de importación:** la aplicación acepta archivos `.zip` de hasta **500
MB**. Un proyecto con muchas imágenes puede exportarse sin problema y, aun así,
no importarse, porque la exportación no tiene ese límite. Dentro del `.zip`, el
contenido descomprimido no puede pasar de 1 GiB.

## Actualizar la aplicación

Cuando recibas una versión nueva de la carpeta `InstaMaker`:

1. Cierra la aplicación con `Ctrl+C`.
2. Reemplaza el contenido de la carpeta, **sin borrar `data/`**.
3. Ejecuta `npm install` y luego `npm run serve`.

## Problemas frecuentes

- **«No se pudo conectar con InstaMaker»:** la terminal con `npm run serve` está
  cerrada. Ábrela de nuevo desde la carpeta `InstaMaker`.
- **«Falta la clave de Gemini»:** agrégala en Ajustes.
- **«Gemini rechazó la clave»:** la clave está mal copiada o fue revocada. Crea
  una nueva en Google AI Studio y pégala en Ajustes.
- **«Se agotaron los créditos de Gemini»:** recarga saldo en Google AI Studio.
- **El puerto 3000 está ocupado:** otra aplicación lo usa. Cierra esa aplicación
  o ejecuta `PORT=3001 npm run serve` y abre <http://localhost:3001>. En
  Windows, define la variable antes en la misma terminal: `set PORT=3001` y
  luego `npm run serve`.
- **`npm: command not found`:** Node.js no está instalado o la terminal se abrió
  antes de instalarlo. Reinicia la terminal.
