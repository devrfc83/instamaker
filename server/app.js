import express from "express";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { abrirDb, ajuste, guardarAjuste, transaccion } from "./db.js";
import { crearAlmacen } from "./almacen.js";
import { CARCASA_BASE } from "./estilos.js";
import { construirPrompt, promptRecurso } from "./prompt.js";
import { bloquesReferencia, generarImagen, extensionDe, rutasReferencia } from "./gemini.js";
import { montarCarcasa } from "./carcasa.js";
import { CARPETAS, TIPOS, ErrorHttp, normalizarNombre, requerido, validarCarcasa } from "./util.js";
import { normalizarRecurso } from "./normalizar.js";
import { exportarProyecto, importarProyecto } from "./transferir.js";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const fechaValida = (f) => FECHA.test(f) && !Number.isNaN(Date.parse(f + "T00:00:00Z"));

export function crearApp({ dataDir, geminiBase, fetchFn, distDir } = {}) {
  const db = abrirDb(dataDir);
  const alm = crearAlmacen(dataDir);
  const baseUrl = geminiBase || process.env.INSTAMAKER_GEMINI_URL || "https://generativelanguage.googleapis.com";
  const app = express();
  // App local: rechaza Host/Origin ajenos (otras páginas web o DNS rebinding no pueden usar la API).
  app.use((q, res, next) => {
    const host = String(q.headers.host ?? "").replace(/:\d+$/, "");
    if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) return res.status(403).json({ error: "Acceso no permitido." });
    const origen = q.headers.origin;
    if (origen && origen !== "null" && new URL(origen).host !== q.headers.host) return res.status(403).json({ error: "Origen no permitido." });
    if (origen === "null") return res.status(403).json({ error: "Origen no permitido." });
    next();
  });
  app.use(express.json({ limit: "2mb" }));
  const imagenCruda = express.raw({ type: "image/*", limit: "30mb" });

  // ---- utilidades ----
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const claveGemini = () => ajuste(db, "gemini_api_key") || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  const modelo = () => ajuste(db, "modelo") || process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3";
  const tope = () => Number(ajuste(db, "tope_mensual", "100"));
  const usoMes = () => get("SELECT COUNT(*) n FROM usos WHERE creado >= date('now','start of month')").n;
  const proyecto = (id) => {
    const p = get("SELECT * FROM proyectos WHERE id=?", id);
    if (!p) throw new ErrorHttp(404, "Proyecto no encontrado.");
    return { ...p, carcasa: JSON.parse(p.carcasa) };
  };
  const estiloDe = (p) => get("SELECT * FROM estilos WHERE id=?", p.estilo_id) ?? get("SELECT * FROM estilos ORDER BY id LIMIT 1");
  const recurso = (id) => {
    const r = get("SELECT * FROM recursos WHERE id=?", id);
    if (!r) throw new ErrorHttp(404, "Recurso no encontrado.");
    return r;
  };

  function verificarTope() {
    const t = tope();
    if (t > 0 && usoMes() >= t) throw new ErrorHttp(429, `Alcanzaste el tope mensual de ${t} generaciones. Súbelo en Ajustes si quieres seguir.`);
  }

  // Las llamadas a Gemini se hacen de una en una para no saturar la cuenta.
  let cola = Promise.resolve();
  const encolar = (fn) => {
    const p = cola.then(fn, fn);
    cola = p.catch(() => {});
    return p;
  };

  async function llamarGemini(p, prompt) {
    verificarTope();
    const bloques = await bloquesReferencia(prompt, alm.resolverRef(p.slug));
    const r = await generarImagen({ clave: claveGemini(), modelo: modelo(), prompt, bloques, baseUrl, fetchFn });
    run("INSERT INTO usos (proyecto_id, tipo) VALUES (?, 'imagen')", p.id);
    return r;
  }

  // ---- ajustes ----
  app.get("/api/estado", (_q, res) => {
    const k = claveGemini();
    res.json({
      tieneClave: Boolean(k),
      claveEnmascarada: k ? `${k.slice(0, 4)}…${k.slice(-4)}` : "",
      modelo: modelo(),
      tope: tope(),
      usoMes: usoMes(),
      carpetaDatos: path.resolve(dataDir),
    });
  });
  app.put("/api/ajustes", (q, res) => {
    const { clave_gemini, tope_mensual, modelo: m } = q.body ?? {};
    if (typeof clave_gemini === "string") guardarAjuste(db, "gemini_api_key", clave_gemini.trim());
    if (tope_mensual !== undefined) {
      requerido(Number.isInteger(tope_mensual) && tope_mensual >= 0, "El tope debe ser un entero (0 = sin tope).");
      guardarAjuste(db, "tope_mensual", tope_mensual);
    }
    if (typeof m === "string" && m.trim()) guardarAjuste(db, "modelo", m.trim());
    res.json({ ok: true });
  });

  // ---- estilos ----
  const validarEstilo = (b) => {
    for (const k of ["nombre", "intro", "regla_estilo", "tipografia"]) requerido(typeof b?.[k] === "string" && b[k].trim(), `Falta '${k}'.`);
    return { nombre: b.nombre.trim(), intro: b.intro.trim(), regla_estilo: b.regla_estilo.trim(), tipografia: b.tipografia.trim() };
  };
  app.get("/api/estilos", (_q, res) => res.json(all("SELECT * FROM estilos ORDER BY id")));
  app.post("/api/estilos", (q, res) => {
    const e = validarEstilo(q.body);
    requerido(!get("SELECT 1 x FROM estilos WHERE nombre=?", e.nombre), "Ya existe un estilo con ese nombre.", 409);
    const r = run("INSERT INTO estilos (nombre,intro,regla_estilo,tipografia) VALUES (?,?,?,?)", e.nombre, e.intro, e.regla_estilo, e.tipografia);
    res.status(201).json(get("SELECT * FROM estilos WHERE id=?", r.lastInsertRowid));
  });
  app.put("/api/estilos/:id", (q, res) => {
    const e = validarEstilo(q.body);
    const otro = get("SELECT id FROM estilos WHERE nombre=?", e.nombre);
    requerido(!otro || otro.id === Number(q.params.id), "Ya existe un estilo con ese nombre.", 409);
    run("UPDATE estilos SET nombre=?,intro=?,regla_estilo=?,tipografia=? WHERE id=?", e.nombre, e.intro, e.regla_estilo, e.tipografia, q.params.id);
    res.json(get("SELECT * FROM estilos WHERE id=?", q.params.id));
  });
  app.delete("/api/estilos/:id", (q, res) => {
    const usos = get("SELECT COUNT(*) n FROM proyectos WHERE estilo_id=?", q.params.id).n;
    requerido(!usos, `Hay ${usos} proyecto(s) usando este estilo.`, 409);
    run("DELETE FROM estilos WHERE id=?", q.params.id);
    res.json({ ok: true });
  });

  // ---- proyectos ----
  const salidaProyecto = (p) => ({ ...p, tieneLogo: Boolean(p.logo), estilo: estiloDe(p) });
  app.get("/api/proyectos", (_q, res) => res.json(all("SELECT id FROM proyectos ORDER BY nombre").map((r) => salidaProyecto(proyecto(r.id)))));
  app.post("/api/proyectos", (q, res) => {
    const nombre = String(q.body?.nombre ?? "").trim();
    requerido(nombre, "Falta el nombre del proyecto.");
    const slug = normalizarNombre(nombre).replace(/_/g, "-");
    requerido(slug, "El nombre debe tener letras o números.");
    requerido(!get("SELECT 1 x FROM proyectos WHERE slug=?", slug), "Ya existe un proyecto con ese nombre.", 409);
    const estilo_id = q.body.estilo_id ?? get("SELECT id FROM estilos ORDER BY id LIMIT 1").id;
    const carcasa = validarCarcasa(q.body.carcasa ?? { ...CARCASA_BASE, marca: [{ texto: nombre, color: CARCASA_BASE.color_texto }] });
    const r = run("INSERT INTO proyectos (slug,nombre,estilo_id,carcasa) VALUES (?,?,?,?)", slug, nombre, estilo_id, JSON.stringify(carcasa));
    res.status(201).json(salidaProyecto(proyecto(r.lastInsertRowid)));
  });
  // Proyecto completo en un .zip (sin la clave de Gemini) y su importación en otro equipo.
  const zipCrudo = express.raw({ type: ["application/zip", "application/octet-stream", "application/x-zip-compressed"], limit: "500mb" });
  app.post("/api/proyectos/importar", zipCrudo, (q, res) => {
    requerido(Buffer.isBuffer(q.body) && q.body.length, "Envía el archivo .zip del proyecto.");
    const id = importarProyecto(db, alm, q.body);
    res.status(201).json(salidaProyecto(proyecto(id)));
  });
  app.get("/api/proyectos/:id/exportar", (q, res) => {
    const p = proyecto(q.params.id);
    res.set("Content-Disposition", `attachment; filename="${p.slug}.instamaker.zip"`);
    res.type("application/zip").send(exportarProyecto(db, alm, p));
  });
  app.get("/api/proyectos/:id", (q, res) => res.json(salidaProyecto(proyecto(q.params.id))));
  app.put("/api/proyectos/:id", (q, res) => {
    const p = proyecto(q.params.id);
    const nombre = String(q.body?.nombre ?? p.nombre).trim();
    requerido(nombre, "Falta el nombre.");
    const estilo_id = q.body.estilo_id ?? p.estilo_id;
    requerido(get("SELECT 1 x FROM estilos WHERE id=?", estilo_id), "Estilo inexistente.");
    const carcasa = validarCarcasa(q.body.carcasa ?? p.carcasa);
    run("UPDATE proyectos SET nombre=?, estilo_id=?, carcasa=? WHERE id=?", nombre, estilo_id, JSON.stringify(carcasa), p.id);
    res.json(salidaProyecto(proyecto(p.id)));
  });
  app.delete("/api/proyectos/:id", (q, res) => {
    const p = proyecto(q.params.id);
    requerido(q.query.confirmar === p.slug, "Para borrar el proyecto confirma con su identificador.", 409);
    run("DELETE FROM proyectos WHERE id=?", p.id);
    alm.borrarProyecto(p.slug);
    res.json({ ok: true });
  });
  app.post("/api/proyectos/:id/logo", imagenCruda, async (q, res) => {
    const p = proyecto(q.params.id);
    requerido(Buffer.isBuffer(q.body) && q.body.length, "Envía la imagen del logo.");
    const png = await sharp(q.body).png().toBuffer().catch(() => {
      throw new ErrorHttp(400, "El archivo no es una imagen válida.");
    });
    fs.mkdirSync(alm.dirProyecto(p.slug), { recursive: true });
    fs.writeFileSync(path.join(alm.dirProyecto(p.slug), "logo.png"), png);
    run("UPDATE proyectos SET logo='logo.png' WHERE id=?", p.id);
    res.json({ ok: true });
  });
  app.delete("/api/proyectos/:id/logo", (q, res) => {
    const p = proyecto(q.params.id);
    alm.borrar(alm.dirProyecto(p.slug), "logo.png");
    run("UPDATE proyectos SET logo=NULL WHERE id=?", p.id);
    res.json({ ok: true });
  });
  const rutaLogo = (p) => (p.logo ? path.join(alm.dirProyecto(p.slug), p.logo) : null);

  app.post("/api/proyectos/:id/carcasa/vista-previa", async (q, res) => {
    const p = proyecto(q.params.id);
    const cfg = validarCarcasa(q.body?.carcasa ?? p.carcasa);
    const caption = String(q.body?.caption || "Así se vería el texto del post.");
    const ultima = get(
      "SELECT g.imagen, po.slug FROM generaciones g JOIN posts po ON po.id=g.post_id WHERE po.proyecto_id=? AND g.imagen IS NOT NULL ORDER BY g.id DESC LIMIT 1",
      p.id,
    );
    const archivo = ultima && path.join(alm.dirSub(p.slug, "generaciones"), ultima.imagen);
    const ilustracion =
      archivo && fs.existsSync(archivo)
        ? archivo
        : Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fa6ba"/><stop offset="1" stop-color="#46e0c4"/></linearGradient></defs><rect width="800" height="800" fill="url(#g)"/></svg>`);
    const logoPath = rutaLogo(p);
    const png = await montarCarcasa({ ilustracion, caption, cfg, logo: logoPath && fs.existsSync(logoPath) ? logoPath : null });
    res.type("png").send(png);
  });

  // ---- recursos (personajes, escenarios, artefactos) ----
  const salidaRecurso = (r, slug) => ({ ...r, url: r.imagen ? `/media/${slug}/${CARPETAS[r.tipo].toLowerCase()}/${r.imagen}` : null });
  app.get("/api/proyectos/:id/recursos", (q, res) => {
    const p = proyecto(q.params.id);
    const tipo = q.query.tipo;
    requerido(!tipo || TIPOS.includes(tipo), "Tipo inválido.");
    const filas = tipo
      ? all("SELECT * FROM recursos WHERE proyecto_id=? AND tipo=? ORDER BY orden, id", p.id, tipo)
      : all("SELECT * FROM recursos WHERE proyecto_id=? ORDER BY tipo, orden, id", p.id);
    res.json(filas.map((r) => salidaRecurso(r, p.slug)));
  });

  async function generarRecurso(p, r, refIds) {
    const estilo = estiloDe(p);
    const prompt = promptRecurso({ tipo: r.tipo, descripcion: r.descripcion, estilo });
    const refs = new Set();
    for (const id of refIds) {
      const o = get("SELECT * FROM recursos WHERE id=? AND proyecto_id=? AND imagen IS NOT NULL", id, p.id);
      if (o) refs.add(`${CARPETAS[o.tipo]}/${o.imagen}`);
    }
    for (const rel of rutasReferencia(r.descripcion)) refs.add(rel);
    if (r.tipo === "personaje" && refs.size === 0) {
      for (const o of all("SELECT * FROM recursos WHERE proyecto_id=? AND tipo='personaje' AND imagen IS NOT NULL AND id<>? ORDER BY orden,id LIMIT 4", p.id, r.id))
        refs.add(`Personajes/${o.imagen}`);
    }
    if (r.tipo !== "personaje" && refs.size === 0) {
      for (const o of all("SELECT * FROM recursos WHERE proyecto_id=? AND tipo=? AND imagen IS NOT NULL AND id<>? ORDER BY orden,id LIMIT 2", p.id, r.tipo, r.id))
        refs.add(`${CARPETAS[r.tipo]}/${o.imagen}`);
    }
    const textoRefs = [...refs].map((x) => `Referencia de estilo: ${x}`).join("\n");
    const completo = textoRefs ? `${prompt}\n\n${textoRefs}` : prompt;
    try {
      const { buffer, mime } = await llamarGemini(p, completo);
      const archivo = await alm.guardarImagen(alm.dirTipo(p.slug, r.tipo), r.nombre, await normalizarRecurso(r.tipo, buffer));
      run("UPDATE recursos SET imagen=?, estado='listo', error=NULL WHERE id=?", archivo, r.id);
    } catch (e) {
      run("UPDATE recursos SET estado='error', error=? WHERE id=?", e.message, r.id);
    }
  }

  app.post("/api/proyectos/:id/recursos", (q, res) => {
    const p = proyecto(q.params.id);
    const { tipo, descripcion = "", generar = false, referencias = [] } = q.body ?? {};
    const nombreVisible = String(q.body?.nombre_visible ?? "").trim() || null;
    requerido(TIPOS.includes(tipo), "Tipo inválido.");
    const nombre = normalizarNombre(q.body?.nombre);
    requerido(nombre, "El nombre debe tener letras o números.");
    requerido(!get("SELECT 1 x FROM recursos WHERE proyecto_id=? AND tipo=? AND nombre=?", p.id, tipo, nombre), `Ya existe ${tipo} '${nombre}' en este proyecto.`, 409);
    if (generar) {
      requerido(String(descripcion).trim(), "Para generar con Gemini describe lo que quieres.");
      verificarTope();
    }
    const orden = get("SELECT COALESCE(MAX(orden),0)+1 n FROM recursos WHERE proyecto_id=? AND tipo=?", p.id, tipo).n;
    const r = run("INSERT INTO recursos (proyecto_id,tipo,nombre,nombre_visible,descripcion,orden,estado) VALUES (?,?,?,?,?,?,?)", p.id, tipo, nombre, nombreVisible, String(descripcion).trim(), orden, generar ? "generando" : "listo");
    const fila = recurso(r.lastInsertRowid);
    if (generar) encolar(() => generarRecurso(p, fila, referencias));
    res.status(201).json(salidaRecurso(fila, p.slug));
  });
  app.get("/api/recursos/:id", (q, res) => {
    const r = recurso(q.params.id);
    res.json(salidaRecurso(r, get("SELECT slug FROM proyectos WHERE id=?", r.proyecto_id).slug));
  });
  app.put("/api/recursos/:id", (q, res) => {
    const r = recurso(q.params.id);
    const p = proyecto(r.proyecto_id);
    const nombreVisible = q.body?.nombre_visible === undefined ? r.nombre_visible : String(q.body.nombre_visible).trim() || null;
    run("UPDATE recursos SET descripcion=?, archivado=?, nombre_visible=? WHERE id=?", String(q.body?.descripcion ?? r.descripcion).trim(), q.body?.archivado ? 1 : 0, nombreVisible, r.id);
    res.json(salidaRecurso(recurso(r.id), p.slug));
  });
  app.post("/api/recursos/:id/imagen", imagenCruda, async (q, res) => {
    const r = recurso(q.params.id);
    const p = proyecto(r.proyecto_id);
    requerido(Buffer.isBuffer(q.body) && q.body.length, "Envía la imagen.");
    const archivo = await alm.guardarImagen(alm.dirTipo(p.slug, r.tipo), r.nombre, await normalizarRecurso(r.tipo, q.body));
    run("UPDATE recursos SET imagen=?, estado='listo', error=NULL WHERE id=?", archivo, r.id);
    res.json(salidaRecurso(recurso(r.id), p.slug));
  });
  app.post("/api/recursos/:id/regenerar", (q, res) => {
    const r = recurso(q.params.id);
    const p = proyecto(r.proyecto_id);
    requerido(r.estado !== "generando", "Ya se está generando.", 409);
    requerido(r.descripcion.trim(), "Agrega una descripción para generar con Gemini.");
    verificarTope();
    run("UPDATE recursos SET estado='generando', error=NULL WHERE id=?", r.id);
    encolar(() => generarRecurso(p, recurso(r.id), q.body?.referencias ?? []));
    res.json(salidaRecurso(recurso(r.id), p.slug));
  });
  app.delete("/api/recursos/:id", (q, res) => {
    const r = recurso(q.params.id);
    const p = proyecto(r.proyecto_id);
    const usan = all("SELECT po.slug FROM posts po WHERE po.escenario_id=? UNION SELECT po.slug FROM posts po JOIN post_recursos pr ON pr.post_id=po.id WHERE pr.recurso_id=?", r.id, r.id);
    requerido(!usan.length || q.query.forzar === "1", `Lo usan ${usan.length} post(s): ${usan.map((u) => u.slug).join(", ")}. Archívalo, o borra igualmente.`, 409);
    alm.borrar(alm.dirTipo(p.slug, r.tipo), r.imagen);
    run("DELETE FROM recursos WHERE id=?", r.id);
    res.json({ ok: true });
  });

  // ---- posts ----
  function estadoPost(post) {
    const g = post.generacion_id ? get("SELECT * FROM generaciones WHERE id=?", post.generacion_id) : null;
    if (get("SELECT 1 x FROM generaciones WHERE post_id=? AND estado IN ('pendiente','generando')", post.id)) return "generando";
    if (g?.final) return "listo";
    if (g?.imagen) return "ilustrado";
    return "borrador";
  }
  function salidaPost(post, slugProyecto) {
    const g = post.generacion_id ? get("SELECT * FROM generaciones WHERE id=?", post.generacion_id) : null;
    const ids = all("SELECT recurso_id id FROM post_recursos WHERE post_id=?", post.id).map((r) => r.id);
    const rec = ids.map((id) => get("SELECT id,tipo FROM recursos WHERE id=?", id));
    return {
      ...post,
      estado: estadoPost(post),
      personajes: rec.filter((r) => r.tipo === "personaje").map((r) => r.id),
      artefactos: rec.filter((r) => r.tipo === "artefacto").map((r) => r.id),
      miniatura: g?.imagen ? `/media/${slugProyecto}/generaciones/${g.imagen}` : null,
      finalUrl: g?.final ? `/media/${slugProyecto}/finales/${g.final}` : null,
    };
  }
  const postRow = (id) => {
    const po = get("SELECT * FROM posts WHERE id=?", id);
    if (!po) throw new ErrorHttp(404, "Post no encontrado.");
    return po;
  };

  function validarPost(p, b, existente) {
    const slug = existente ? existente.slug : normalizarNombre(b.slug).replace(/_/g, "-");
    requerido(/^[a-z0-9_-]+$/.test(slug) && slug, "El identificador del post debe tener letras o números.");
    const fecha = String(b.fecha ?? existente?.fecha ?? "");
    requerido(fechaValida(fecha), "La fecha debe tener formato AAAA-MM-DD.");
    const hora = String(b.hora_del_dia ?? "").trim().toLowerCase();
    requerido(["", "día", "noche"].includes(hora), "La hora del día debe ser 'día' o 'noche'.");
    const caption = String(b.caption ?? "");
    requerido(caption.trim(), "Falta el texto de la carcasa (caption).");
    const escena = String(b.descripcion_escena ?? "").trim();
    requerido(escena, "Describe la escena.");
    let escenario_id = b.escenario_id ?? null;
    if (escenario_id) requerido(get("SELECT 1 x FROM recursos WHERE id=? AND proyecto_id=? AND tipo='escenario'", escenario_id, p.id), "Escenario inválido.");
    const ids = [...new Set([...(b.personajes ?? []), ...(b.artefactos ?? [])])];
    for (const id of ids) requerido(get("SELECT 1 x FROM recursos WHERE id=? AND proyecto_id=? AND tipo IN ('personaje','artefacto')", id, p.id), `Recurso inválido (${id}).`);
    return {
      slug, fecha, hora_del_dia: hora || null, caption, descripcion_escena: escena, escenario_id,
      texto_y_objetos: String(b.texto_y_objetos ?? "").trim(),
      texto_exacto: String(b.texto_exacto ?? "").trim(), ids,
    };
  }

  app.get("/api/proyectos/:id/posts", (q, res) => {
    const p = proyecto(q.params.id);
    res.json(all("SELECT * FROM posts WHERE proyecto_id=? ORDER BY fecha DESC, id DESC", p.id).map((x) => salidaPost(x, p.slug)));
  });
  app.post("/api/proyectos/:id/posts", (q, res) => {
    const p = proyecto(q.params.id);
    const v = validarPost(p, q.body ?? {}, null);
    requerido(!get("SELECT 1 x FROM posts WHERE proyecto_id=? AND slug=?", p.id, v.slug), `Ya existe un post '${v.slug}'.`, 409);
    const id = transaccion(db, () => {
      const r = run("INSERT INTO posts (proyecto_id,slug,fecha,caption,escenario_id,hora_del_dia,descripcion_escena,texto_y_objetos,texto_exacto) VALUES (?,?,?,?,?,?,?,?,?)",
        p.id, v.slug, v.fecha, v.caption, v.escenario_id, v.hora_del_dia, v.descripcion_escena, v.texto_y_objetos, v.texto_exacto);
      for (const rid of v.ids) run("INSERT INTO post_recursos VALUES (?,?)", r.lastInsertRowid, rid);
      return r.lastInsertRowid;
    });
    res.status(201).json(salidaPost(postRow(id), p.slug));
  });
  app.get("/api/posts/:id", (q, res) => {
    const po = postRow(q.params.id);
    res.json(salidaPost(po, proyecto(po.proyecto_id).slug));
  });
  app.put("/api/posts/:id", (q, res) => {
    const po = postRow(q.params.id);
    const p = proyecto(po.proyecto_id);
    const v = validarPost(p, q.body ?? {}, po);
    transaccion(db, () => {
      run("UPDATE posts SET fecha=?,caption=?,escenario_id=?,hora_del_dia=?,descripcion_escena=?,texto_y_objetos=?,texto_exacto=? WHERE id=?",
        v.fecha, v.caption, v.escenario_id, v.hora_del_dia, v.descripcion_escena, v.texto_y_objetos, v.texto_exacto, po.id);
      run("DELETE FROM post_recursos WHERE post_id=?", po.id);
      for (const rid of v.ids) run("INSERT INTO post_recursos VALUES (?,?)", po.id, rid);
    });
    res.json(salidaPost(postRow(po.id), p.slug));
  });
  app.delete("/api/posts/:id", (q, res) => {
    const po = postRow(q.params.id);
    const p = proyecto(po.proyecto_id);
    for (const g of all("SELECT * FROM generaciones WHERE post_id=?", po.id)) {
      alm.borrar(alm.dirSub(p.slug, "generaciones"), g.imagen);
      alm.borrar(alm.dirSub(p.slug, "finales"), g.final);
    }
    run("DELETE FROM posts WHERE id=?", po.id);
    res.json({ ok: true });
  });

  function armarPrompt(po) {
    const p = proyecto(po.proyecto_id);
    const sel = all("SELECT r.* FROM recursos r JOIN post_recursos pr ON pr.recurso_id=r.id WHERE pr.post_id=? ORDER BY r.orden, r.id", po.id);
    const escenario = po.escenario_id ? get("SELECT * FROM recursos WHERE id=?", po.escenario_id) : null;
    const prompt = construirPrompt({
      estilo: estiloDe(p),
      post: po,
      personajes: sel.filter((r) => r.tipo === "personaje"),
      escenario,
      artefactos: sel.filter((r) => r.tipo === "artefacto"),
    });
    return { p, prompt };
  }
  app.get("/api/posts/:id/prompt", (q, res) => {
    const po = postRow(q.params.id);
    const { p, prompt } = armarPrompt(po);
    const resolver = alm.resolverRef(p.slug);
    const referencias = rutasReferencia(prompt).map((rel) => {
      const abs = resolver(rel);
      const [carpeta, archivo] = rel.split("/");
      return { ruta: rel, existe: Boolean(abs && fs.existsSync(abs)), url: `/media/${p.slug}/${carpeta.toLowerCase()}/${archivo}` };
    });
    res.json({ prompt, referencias });
  });

  async function montarGeneracion(p, po, g) {
    const logoPath = rutaLogo(p);
    const png = await montarCarcasa({
      ilustracion: path.join(alm.dirSub(p.slug, "generaciones"), g.imagen),
      caption: po.caption,
      cfg: p.carcasa,
      logo: logoPath && fs.existsSync(logoPath) ? logoPath : null,
    });
    const meta = await sharp(png).metadata();
    if (meta.width !== 1080 || meta.height !== 1350) throw new Error("El PNG no mide 1080x1350.");
    const nombre = `${po.fecha}_${po.slug}_${g.id}.png`;
    fs.mkdirSync(alm.dirSub(p.slug, "finales"), { recursive: true });
    fs.writeFileSync(path.join(alm.dirSub(p.slug, "finales"), nombre), png);
    run("UPDATE generaciones SET final=? WHERE id=?", nombre, g.id);
  }

  app.post("/api/posts/:id/generar", (q, res) => {
    const po = postRow(q.params.id);
    requerido(!get("SELECT 1 x FROM generaciones WHERE post_id=? AND estado IN ('pendiente','generando')", po.id), "Ya se está generando este post.", 409);
    const { p, prompt } = armarPrompt(po);
    verificarTope();
    const r = run("INSERT INTO generaciones (post_id,prompt,estado) VALUES (?,?, 'generando')", po.id, prompt);
    const gid = Number(r.lastInsertRowid);
    encolar(async () => {
      try {
        const { buffer, mime } = await llamarGemini(p, prompt);
        const nombre = `${po.fecha}_${po.slug}_${gid}.${extensionDe(mime)}`;
        fs.mkdirSync(alm.dirSub(p.slug, "generaciones"), { recursive: true });
        fs.writeFileSync(path.join(alm.dirSub(p.slug, "generaciones"), nombre), buffer);
        run("UPDATE generaciones SET imagen=? WHERE id=?", nombre, gid);
        const fresco = postRow(po.id);
        if (!fresco.generacion_id) run("UPDATE posts SET generacion_id=? WHERE id=?", gid, po.id);
        let aviso = null;
        if (postRow(po.id).generacion_id === gid) {
          try {
            await montarGeneracion(p, fresco, get("SELECT * FROM generaciones WHERE id=?", gid));
          } catch (e) {
            aviso = `La ilustración se generó, pero falló el montaje de la carcasa: ${e.message}`;
          }
        }
        run("UPDATE generaciones SET estado='listo', error=? WHERE id=?", aviso, gid);
      } catch (e) {
        run("UPDATE generaciones SET estado='error', error=? WHERE id=?", e.message, gid);
      }
    });
    res.status(202).json(get("SELECT * FROM generaciones WHERE id=?", gid));
  });

  const salidaGen = (g, slug) => ({
    ...g,
    url: g.imagen ? `/media/${slug}/generaciones/${g.imagen}` : null,
    finalUrl: g.final ? `/media/${slug}/finales/${g.final}` : null,
  });
  app.get("/api/posts/:id/generaciones", (q, res) => {
    const po = postRow(q.params.id);
    const p = proyecto(po.proyecto_id);
    res.json(all("SELECT * FROM generaciones WHERE post_id=? ORDER BY id DESC", po.id).map((g) => ({ ...salidaGen(g, p.slug), elegida: g.id === po.generacion_id })));
  });
  app.get("/api/generaciones/:id", (q, res) => {
    const g = get("SELECT * FROM generaciones WHERE id=?", q.params.id);
    requerido(g, "Generación no encontrada.", 404);
    const po = postRow(g.post_id);
    res.json({ ...salidaGen(g, proyecto(po.proyecto_id).slug), elegida: g.id === po.generacion_id });
  });
  app.post("/api/generaciones/:id/elegir", async (q, res) => {
    const g = get("SELECT * FROM generaciones WHERE id=?", q.params.id);
    requerido(g, "Generación no encontrada.", 404);
    requerido(g.imagen, "Esa generación no tiene imagen.");
    const po = postRow(g.post_id);
    const p = proyecto(po.proyecto_id);
    run("UPDATE posts SET generacion_id=? WHERE id=?", g.id, po.id);
    if (!g.final) await montarGeneracion(p, po, g);
    res.json(salidaGen(get("SELECT * FROM generaciones WHERE id=?", g.id), p.slug));
  });
  // Vuelve a montar la carcasa con la ilustración elegida (p. ej. tras editar el texto o la carcasa).
  app.post("/api/posts/:id/montar", async (q, res) => {
    const po = postRow(q.params.id);
    const p = proyecto(po.proyecto_id);
    const g = po.generacion_id && get("SELECT * FROM generaciones WHERE id=?", po.generacion_id);
    requerido(g?.imagen, "Primero genera o sube una ilustración.");
    alm.borrar(alm.dirSub(p.slug, "finales"), g.final);
    await montarGeneracion(p, po, g);
    res.json(salidaGen(get("SELECT * FROM generaciones WHERE id=?", g.id), p.slug));
  });
  app.post("/api/posts/:id/subir-ilustracion", imagenCruda, async (q, res) => {
    const po = postRow(q.params.id);
    const p = proyecto(po.proyecto_id);
    requerido(Buffer.isBuffer(q.body) && q.body.length, "Envía la imagen.");
    const r = run("INSERT INTO generaciones (post_id,prompt,estado) VALUES (?, '(ilustración subida a mano)', 'listo')", po.id);
    const gid = Number(r.lastInsertRowid);
    const dir = alm.dirSub(p.slug, "generaciones");
    const archivo = await alm.guardarImagen(dir, `${po.fecha}_${po.slug}_${gid}`, q.body).catch((e) => {
      run("DELETE FROM generaciones WHERE id=?", gid);
      throw e;
    });
    run("UPDATE generaciones SET imagen=? WHERE id=?", archivo, gid);
    run("UPDATE posts SET generacion_id=? WHERE id=?", gid, po.id);
    await montarGeneracion(p, postRow(po.id), get("SELECT * FROM generaciones WHERE id=?", gid));
    res.status(201).json(salidaGen(get("SELECT * FROM generaciones WHERE id=?", gid), p.slug));
  });
  app.get("/api/posts/:id/descargar", (q, res) => {
    const po = postRow(q.params.id);
    const p = proyecto(po.proyecto_id);
    const g = po.generacion_id && get("SELECT * FROM generaciones WHERE id=?", po.generacion_id);
    const tipo = q.query.tipo === "caricatura" ? "caricatura" : "final";
    const archivo = tipo === "final" ? g?.final && path.join(alm.dirSub(p.slug, "finales"), g.final) : g?.imagen && path.join(alm.dirSub(p.slug, "generaciones"), g.imagen);
    requerido(archivo && fs.existsSync(archivo), "Todavía no hay imagen para descargar.", 404);
    res.download(archivo, `${po.fecha}_${po.slug}${tipo === "caricatura" ? "_caricatura" : ""}${path.extname(archivo)}`);
  });

  // ---- archivos e interfaz ----
  app.use("/media", express.static(alm.base, { fallthrough: false, maxAge: "5m" }));
  if (distDir && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^\/(?!api|media).*/, (_q, res) => res.sendFile(path.join(distDir, "index.html")));
  }

  app.use("/api", (_q, _r, next) => next(new ErrorHttp(404, "Ruta no encontrada.")));
  app.use((err, _q, res, _n) => {
    if (err instanceof ErrorHttp) return res.status(err.estado).json({ error: err.message });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "El archivo es demasiado grande." });
    if (err.status === 404) return res.status(404).json({ error: "No encontrado." });
    console.error(err);
    res.status(500).json({ error: "Error interno: " + err.message });
  });

  return { app, db, close: () => db.close() };
}
