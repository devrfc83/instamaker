import fs from "node:fs";
import path from "node:path";
import { crearZip, leerZip } from "./zip.js";
import { transaccion } from "./db.js";
import { CARPETAS, ErrorHttp, TIPOS, normalizarNombre, requerido, validarCarcasa } from "./util.js";

// Formato de archivo: un ZIP con proyecto.json (filas de la base de datos, con ids locales)
// y la carpeta archivos/ con las imágenes del proyecto. La clave de Gemini nunca se exporta.
const FORMATO = "instamaker-proyecto";
const VERSION = 1;
const CARPETAS_IMAGENES = ["personajes", "escenarios", "artefactos", "generaciones", "finales"];
const EN_CURSO = ["pendiente", "generando"];

function listarArchivos(dir) {
  if (!fs.existsSync(dir)) return [];
  const salida = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) salida.push(...listarArchivos(abs));
    else if (e.isFile()) salida.push(abs);
  }
  return salida;
}

/** Devuelve el Buffer del ZIP con el proyecto completo. */
export function exportarProyecto(db, alm, p) {
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const estilo = db.prepare("SELECT nombre, intro, regla_estilo, tipografia FROM estilos WHERE id=?").get(p.estilo_id);
  const recursos = all("SELECT * FROM recursos WHERE proyecto_id=? ORDER BY id", p.id);
  const posts = all("SELECT * FROM posts WHERE proyecto_id=? ORDER BY id", p.id);
  const generaciones = all("SELECT g.* FROM generaciones g JOIN posts po ON po.id=g.post_id WHERE po.proyecto_id=? ORDER BY g.id", p.id);

  const manifiesto = {
    formato: FORMATO,
    version: VERSION,
    exportado: new Date().toISOString(),
    estilo: estilo ?? null,
    proyecto: { slug: p.slug, nombre: p.nombre, carcasa: p.carcasa }, // ya viene parseada desde proyecto()
    recursos: recursos.map((r) => ({
      id: r.id, tipo: r.tipo, nombre: r.nombre, nombre_visible: r.nombre_visible, descripcion: r.descripcion,
      imagen: r.imagen, estado: r.estado, error: r.error, orden: r.orden, archivado: r.archivado,
    })),
    posts: posts.map((po) => ({
      id: po.id, slug: po.slug, fecha: po.fecha, caption: po.caption, hora_del_dia: po.hora_del_dia,
      descripcion_escena: po.descripcion_escena, texto_y_objetos: po.texto_y_objetos, texto_exacto: po.texto_exacto,
      escenario_id: po.escenario_id, generacion_id: po.generacion_id,
      recursos: all("SELECT recurso_id FROM post_recursos WHERE post_id=?", po.id).map((x) => x.recurso_id),
    })),
    generaciones: generaciones.map((g) => ({
      id: g.id, post_id: g.post_id, prompt: g.prompt, imagen: g.imagen, final: g.final,
      estado: g.estado, error: g.error, creada: g.creada,
    })),
  };

  const raiz = alm.dirProyecto(p.slug);
  const archivos = listarArchivos(raiz).map((abs) => ({
    nombre: "archivos/" + path.relative(raiz, abs).split(path.sep).join("/"),
    datos: fs.readFileSync(abs),
  }));
  return crearZip([{ nombre: "proyecto.json", datos: Buffer.from(JSON.stringify(manifiesto, null, 2), "utf8") }, ...archivos]);
}

/** Crea un proyecto nuevo a partir de un ZIP exportado. Devuelve su id. */
export function importarProyecto(db, alm, buffer) {
  let archivos;
  try {
    archivos = leerZip(buffer);
  } catch (e) {
    throw new ErrorHttp(400, `El archivo no es un proyecto válido: ${e.message}`);
  }
  const crudo = archivos.get("proyecto.json");
  requerido(crudo, "El archivo no contiene proyecto.json.");
  let m;
  try {
    m = JSON.parse(crudo.toString("utf8"));
  } catch {
    throw new ErrorHttp(400, "proyecto.json no es válido.");
  }
  requerido(m.formato === FORMATO && m.version === VERSION, "Este archivo no es un proyecto de InstaMaker compatible con esta versión.");

  const pr = m.proyecto ?? {};
  const nombre = String(pr.nombre ?? "").trim();
  requerido(nombre, "El proyecto no tiene nombre.");
  const carcasa = validarCarcasa(pr.carcasa);
  const base = normalizarNombre(nombre).replace(/_/g, "-");
  requerido(base, "El nombre del proyecto debe tener letras o números.");
  let slug = base;
  for (let n = 2; db.prepare("SELECT 1 x FROM proyectos WHERE slug=?").get(slug); n++) slug = `${base}-${n}`;

  // Solo se aceptan archivos dentro de las carpetas de imágenes conocidas.
  const rutasValidas = new Map();
  for (const [nom, datos] of archivos) {
    if (!nom.startsWith("archivos/")) continue;
    const rel = nom.slice("archivos/".length);
    const partes = rel.split("/");
    const ok = rel === "logo.png" || (partes.length === 2 && CARPETAS_IMAGENES.includes(partes[0]));
    if (ok) rutasValidas.set(rel, datos);
  }
  const tiene = (rel) => rutasValidas.has(rel);

  const dirNuevo = alm.dirProyecto(slug);
  try {
    for (const [rel, datos] of rutasValidas) {
      const destino = path.join(dirNuevo, rel);
      fs.mkdirSync(path.dirname(destino), { recursive: true });
      fs.writeFileSync(destino, datos);
    }
    return transaccion(db, () => {
      const run = (sql, ...a) => db.prepare(sql).run(...a);
      const estilo = m.estilo ?? {};
      let estiloId = db.prepare("SELECT id FROM estilos WHERE nombre=?").get(String(estilo.nombre ?? ""))?.id;
      if (!estiloId && estilo.nombre) {
        estiloId = Number(run(
          "INSERT INTO estilos (nombre,intro,regla_estilo,tipografia) VALUES (?,?,?,?)",
          String(estilo.nombre), String(estilo.intro ?? ""), String(estilo.regla_estilo ?? ""), String(estilo.tipografia ?? ""),
        ).lastInsertRowid);
      }
      estiloId ??= db.prepare("SELECT id FROM estilos ORDER BY id LIMIT 1").get().id;

      const pid = Number(run(
        "INSERT INTO proyectos (slug,nombre,estilo_id,carcasa,logo) VALUES (?,?,?,?,?)",
        slug, nombre, estiloId, JSON.stringify(carcasa), tiene("logo.png") ? "logo.png" : null,
      ).lastInsertRowid);

      const idRecurso = new Map();
      for (const r of Array.isArray(m.recursos) ? m.recursos : []) {
        requerido(TIPOS.includes(r.tipo), "Recurso con tipo inválido en el archivo.");
        const carpeta = CARPETAS[r.tipo].toLowerCase();
        const imagen = r.imagen && tiene(`${carpeta}/${r.imagen}`) ? r.imagen : null;
        const enCurso = EN_CURSO.includes(r.estado);
        const nuevo = Number(run(
          "INSERT INTO recursos (proyecto_id,tipo,nombre,nombre_visible,descripcion,imagen,estado,error,orden,archivado) VALUES (?,?,?,?,?,?,?,?,?,?)",
          pid, r.tipo, normalizarNombre(r.nombre), r.nombre_visible ?? null, String(r.descripcion ?? ""), imagen,
          enCurso ? "error" : (r.estado ?? "listo"), enCurso ? "Interrumpida al exportar." : (r.error ?? null), Number(r.orden ?? 0), r.archivado ? 1 : 0,
        ).lastInsertRowid);
        idRecurso.set(r.id, nuevo);
      }

      const idPost = new Map();
      const postsConGen = [];
      for (const po of Array.isArray(m.posts) ? m.posts : []) {
        const nuevo = Number(run(
          "INSERT INTO posts (proyecto_id,slug,fecha,caption,escenario_id,hora_del_dia,descripcion_escena,texto_y_objetos,texto_exacto) VALUES (?,?,?,?,?,?,?,?,?)",
          pid, normalizarNombre(po.slug).replace(/_/g, "-"), String(po.fecha), String(po.caption ?? ""),
          idRecurso.get(po.escenario_id) ?? null, po.hora_del_dia ?? null, String(po.descripcion_escena ?? ""),
          String(po.texto_y_objetos ?? ""), String(po.texto_exacto ?? ""),
        ).lastInsertRowid);
        idPost.set(po.id, nuevo);
        for (const rid of po.recursos ?? []) if (idRecurso.has(rid)) run("INSERT OR IGNORE INTO post_recursos VALUES (?,?)", nuevo, idRecurso.get(rid));
        postsConGen.push([nuevo, po.generacion_id]);
      }

      const idGen = new Map();
      for (const g of Array.isArray(m.generaciones) ? m.generaciones : []) {
        if (!idPost.has(g.post_id)) continue;
        const enCurso = EN_CURSO.includes(g.estado);
        const nuevo = Number(run(
          "INSERT INTO generaciones (post_id,prompt,imagen,final,estado,error,creada) VALUES (?,?,?,?,?,?,?)",
          idPost.get(g.post_id), String(g.prompt ?? ""),
          g.imagen && tiene(`generaciones/${g.imagen}`) ? g.imagen : null,
          g.final && tiene(`finales/${g.final}`) ? g.final : null,
          enCurso ? "error" : (g.estado ?? "listo"), enCurso ? "Interrumpida al exportar." : (g.error ?? null), g.creada ?? new Date().toISOString(),
        ).lastInsertRowid);
        idGen.set(g.id, nuevo);
      }
      for (const [postId, genAntigua] of postsConGen) {
        if (idGen.has(genAntigua)) run("UPDATE posts SET generacion_id=? WHERE id=?", idGen.get(genAntigua), postId);
      }
      return pid;
    });
  } catch (e) {
    alm.borrarProyecto(slug);
    if (e instanceof ErrorHttp) throw e;
    throw new ErrorHttp(400, `No se pudo importar el proyecto: ${e.message}`);
  }
}
