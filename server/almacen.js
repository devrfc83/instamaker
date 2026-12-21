import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { CARPETAS, ErrorHttp } from "./util.js";

/** Acceso a las carpetas de imágenes de cada proyecto bajo data/proyectos/<slug>/. */
export function crearAlmacen(dataDir) {
  const base = path.join(dataDir, "proyectos");
  const dirProyecto = (slug) => path.join(base, slug);
  const dirTipo = (slug, tipo) => path.join(dirProyecto(slug), CARPETAS[tipo].toLowerCase());
  const dirSub = (slug, sub) => path.join(dirProyecto(slug), sub);

  /** "Personajes/x.png" -> ruta absoluta dentro del proyecto. */
  const resolverRef = (slug) => (rel) => {
    const [carpeta, ...resto] = rel.split("/");
    if (!Object.values(CARPETAS).includes(carpeta) || resto.length !== 1 || resto[0].includes("..")) return null;
    return path.join(dirProyecto(slug), carpeta.toLowerCase(), resto[0]);
  };

  async function guardarImagen(dir, nombreBase, buffer) {
    let meta;
    try {
      meta = await sharp(buffer).metadata();
    } catch {
      throw new ErrorHttp(400, "El archivo no es una imagen válida.");
    }
    let ext;
    let datos = buffer;
    if (meta.format === "png") ext = "png";
    else if (meta.format === "jpeg") ext = "jpg";
    else {
      ext = "png";
      datos = await sharp(buffer).png().toBuffer();
    }
    fs.mkdirSync(dir, { recursive: true });
    for (const e of ["png", "jpg"]) if (e !== ext) fs.rmSync(path.join(dir, `${nombreBase}.${e}`), { force: true });
    fs.writeFileSync(path.join(dir, `${nombreBase}.${ext}`), datos);
    return `${nombreBase}.${ext}`;
  }

  const borrar = (dir, archivo) => archivo && fs.rmSync(path.join(dir, archivo), { force: true });
  const borrarProyecto = (slug) => fs.rmSync(dirProyecto(slug), { recursive: true, force: true });

  return { base, dirProyecto, dirTipo, dirSub, resolverRef, guardarImagen, borrar, borrarProyecto };
}
