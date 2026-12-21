import path from "node:path";
import { fileURLToPath } from "node:url";
import { crearApp } from "./app.js";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = process.env.INSTAMAKER_DATA || path.join(raiz, "data");
const puerto = Number(process.env.PORT || 3000);

const { app } = crearApp({ dataDir, distDir: path.join(raiz, "dist") });
// Solo accesible desde este computador.
app.listen(puerto, "127.0.0.1", () => {
  console.log(`\n  InstaMaker listo: abre http://localhost:${puerto} en tu navegador\n  (Ctrl+C para cerrar)\n`);
});
