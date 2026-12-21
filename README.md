# InstaMaker

Estudio para crear posts de Instagram ilustrados con Gemini. Corre en tu
computador y se usa en el navegador.

- **Instalación y uso diario:** [INSTALL.md](INSTALL.md)
- **Idea y arquitectura:** [IDEA.md](IDEA.md)
- **Notas de desarrollo:** [NOTAS.md](NOTAS.md)

## Desarrollo

```sh
npm install
npm run dev      # servidor + Vite con recarga (http://localhost:5173)
npm run serve    # compila la interfaz y arranca en http://localhost:3000
npm test         # pruebas (no llaman a Gemini)
```

Stack: Node 22.13 o superior, Express 5, `node:sqlite`, React 19, Vite 8,
Tailwind v4, `sharp` y `opentype.js`.
