// Exportar e importar proyectos: ZIP propio y rutas de la API. Sin Gemini: todo se prepara a mano.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { crearApp } from "../server/app.js";
import { crearZip, leerZip } from "../server/zip.js";

test("ZIP: ida y vuelta conserva nombres y contenido", () => {
  const entradas = [
    { nombre: "proyecto.json", datos: Buffer.from('{"a":1}') },
    { nombre: "archivos/personajes/x.png", datos: Buffer.alloc(5000, 7) },
    { nombre: "vacio.txt", datos: Buffer.alloc(0) },
  ];
  const leido = leerZip(crearZip(entradas));
  assert.equal(leido.size, 3);
  for (const e of entradas) assert.deepEqual(leido.get(e.nombre), e.datos);
});

test("ZIP: rechaza contenido alterado y rutas peligrosas", () => {
  const zip = crearZip([{ nombre: "proyecto.json", datos: Buffer.from("hola mundo hola mundo") }]);
  const alterado = Buffer.from(zip);
  const central = alterado.readUInt32LE(alterado.length - 22 + 16); // inicio del directorio central
  alterado.writeUInt32LE((alterado.readUInt32LE(central + 16) ^ 1) >>> 0, central + 16); // CRC guardado alterado
  assert.throws(() => leerZip(alterado), /dañado/);

  const malo = crearZip([{ nombre: "../../evil.txt", datos: Buffer.from("x") }]);
  assert.throws(() => leerZip(malo), /no permitida/);
  assert.throws(() => leerZip(Buffer.from("no es un zip")), /registro final/);
});

async function entorno() {
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), "im-transf-"));
  const { app, close } = crearApp({ dataDir: datos, geminiBase: "http://127.0.0.1:9" });
  const srv = app.listen(0, "127.0.0.1");
  await new Promise((ok) => srv.once("listening", ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const api = async (ruta, { m = "GET", json, raw, tipo } = {}) => {
    const r = await fetch(base + ruta, {
      method: m,
      headers: json ? { "Content-Type": "application/json" } : tipo ? { "Content-Type": tipo } : {},
      body: json ? JSON.stringify(json) : raw,
    });
    const ct = r.headers.get("content-type") ?? "";
    return { estado: r.status, cabeceras: r.headers, cuerpo: ct.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  const cerrar = () => {
    srv.close();
    close();
    fs.rmSync(datos, { recursive: true, force: true });
  };
  return { api, datos, cerrar };
}

test("API: exporta un proyecto y lo importa como copia nueva", async () => {
  const { api, datos, cerrar } = await entorno();
  try {
    const png = await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 200, g: 120, b: 40, alpha: 1 } } }).png().toBuffer();
    const p = (await api("/api/proyectos", { m: "POST", json: { nombre: "Mi Proyecto" } })).cuerpo;
    const per = (await api(`/api/proyectos/${p.id}/recursos`, { m: "POST", json: { tipo: "personaje", nombre: "Rodrigo", nombre_visible: "Rodrigo" } })).cuerpo;
    await api(`/api/recursos/${per.id}/imagen`, { m: "POST", raw: png, tipo: "image/png" });
    const esc = (await api(`/api/proyectos/${p.id}/recursos`, { m: "POST", json: { tipo: "escenario", nombre: "bar" } })).cuerpo;
    const post = (
      await api(`/api/proyectos/${p.id}/posts`, {
        m: "POST",
        json: { slug: "post-uno", fecha: "2026-01-02", caption: "Hola", descripcion_escena: "Un bar", personajes: [per.id], escenario_id: esc.id },
      })
    ).cuerpo;
    const sub = await api(`/api/posts/${post.id}/subir-ilustracion`, { m: "POST", raw: png, tipo: "image/png" });
    assert.equal(sub.estado, 201);

    const exp = await api(`/api/proyectos/${p.id}/exportar`);
    assert.equal(exp.estado, 200);
    assert.match(exp.cabeceras.get("content-disposition"), /mi-proyecto\.instamaker\.zip/);
    const archivos = leerZip(exp.cuerpo);
    assert.ok(archivos.has("proyecto.json"));
    assert.ok(!JSON.stringify([...archivos.keys()]).includes("gemini"));
    assert.ok(!archivos.get("proyecto.json").toString().includes("gemini_api_key"), "la clave no debe exportarse");

    const imp = await api("/api/proyectos/importar", { m: "POST", raw: exp.cuerpo, tipo: "application/zip" });
    assert.equal(imp.estado, 201);
    assert.equal(imp.cuerpo.slug, "mi-proyecto-2");
    assert.notEqual(imp.cuerpo.id, p.id);

    const recs = (await api(`/api/proyectos/${imp.cuerpo.id}/recursos`)).cuerpo;
    assert.equal(recs.length, 2);
    const copia = recs.find((r) => r.tipo === "personaje");
    assert.equal(copia.nombre, "rodrigo");
    assert.equal(copia.nombre_visible, "Rodrigo");
    assert.equal(copia.imagen, "rodrigo.png");
    assert.ok(fs.existsSync(path.join(datos, "proyectos", "mi-proyecto-2", "personajes", "rodrigo.png")));

    const posts = (await api(`/api/proyectos/${imp.cuerpo.id}/posts`)).cuerpo;
    assert.equal(posts.length, 1);
    assert.ok(posts[0].generacion_id, "debe conservar la generación elegida");
    assert.ok(posts[0].miniatura, "la ilustración montada debe viajar con el proyecto");
    assert.equal(posts[0].personajes.length, 1);
    assert.equal(posts[0].personajes[0], copia.id, "el post debe apuntar al personaje copiado");
    assert.equal(posts[0].escenario_id, recs.find((r) => r.tipo === "escenario").id);

    // Importar otra vez crea una tercera copia con otro identificador, sin tocar las anteriores.
    const otra = await api("/api/proyectos/importar", { m: "POST", raw: exp.cuerpo, tipo: "application/zip" });
    assert.equal(otra.cuerpo.slug, "mi-proyecto-3");
    assert.equal((await api("/api/proyectos")).cuerpo.length, 3);
  } finally {
    cerrar();
  }
});

test("API: rechaza archivos que no son proyectos", async () => {
  const { api, cerrar } = await entorno();
  try {
    const basura = await api("/api/proyectos/importar", { m: "POST", raw: Buffer.from("esto no es un zip"), tipo: "application/zip" });
    assert.equal(basura.estado, 400);
    const sinManifiesto = crearZip([{ nombre: "otra.txt", datos: Buffer.from("x") }]);
    const r = await api("/api/proyectos/importar", { m: "POST", raw: sinManifiesto, tipo: "application/zip" });
    assert.equal(r.estado, 400);
    assert.match(r.cuerpo.error, /proyecto.json/);
    assert.equal((await api("/api/proyectos")).cuerpo.length, 0, "no debe quedar ningún proyecto nuevo");
  } finally {
    cerrar();
  }
});
