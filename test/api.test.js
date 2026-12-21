// Pruebas de la API contra un Gemini simulado: nunca se contacta a Google ni se usa una clave real.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { crearApp } from "../server/app.js";
import { montarCarcasa } from "../server/carcasa.js";
import { CARCASA_BASE } from "../server/estilos.js";
import { normalizarNombre } from "../server/util.js";

async function entorno() {
  const png = await sharp({ create: { width: 640, height: 640, channels: 3, background: "#c0803f" } }).png().toBuffer();
  const mock = { peticiones: [], modo: "ok" };
  const gem = http.createServer((q, r) => {
    let t = "";
    q.on("data", (c) => (t += c));
    q.on("end", () => {
      mock.peticiones.push({ url: q.url, clave: q.headers["x-goog-api-key"], cuerpo: JSON.parse(t) });
      if (mock.modo === "402") {
        r.writeHead(402, { "Content-Type": "application/json" });
        return r.end('{"error":{"message":"credits depleted"}}');
      }
      r.writeHead(200, { "Content-Type": "application/json" });
      r.end(JSON.stringify({ steps: [{ type: "model_output", content: [{ type: "image", mime_type: "image/png", data: png.toString("base64") }] }] }));
    });
  });
  await new Promise((ok) => gem.listen(0, "127.0.0.1", ok));
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), "im-api-"));
  const { app, close } = crearApp({ dataDir: datos, geminiBase: `http://127.0.0.1:${gem.address().port}` });
  const srv = app.listen(0, "127.0.0.1");
  await new Promise((ok) => srv.once("listening", ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const api = async (ruta, { m = "GET", json, raw, tipo } = {}) => {
    const r = await fetch(base + ruta, { method: m, headers: json ? { "Content-Type": "application/json" } : tipo ? { "Content-Type": tipo } : {}, body: json ? JSON.stringify(json) : raw });
    const ct = r.headers.get("content-type") ?? "";
    return { estado: r.status, cuerpo: ct.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  const esperar = async (fn) => {
    for (let i = 0; i < 100; i++) {
      const v = await fn();
      if (v) return v;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    throw new Error("tiempo agotado");
  };
  const limpiar = () => {
    srv.close();
    gem.close();
    close();
    fs.rmSync(datos, { recursive: true, force: true });
  };
  return { api, mock, png, esperar, limpiar, puerto: srv.address().port };
}

test("flujo completo: proyecto, biblioteca, post, generación y carcasa", async () => {
  const { api, mock, png, esperar, limpiar } = await entorno();
  try {
    await api("/api/ajustes", { m: "PUT", json: { clave_gemini: "clave-falsa-de-prueba" } });
    const estilos = (await api("/api/estilos")).cuerpo;
    assert.deepEqual(estilos.map((e) => e.nombre), ["Pintura digital", "Texto de libro escolar"]);

    const p = (await api("/api/proyectos", { m: "POST", json: { nombre: "Proyecto de prueba", estilo_id: estilos[1].id } })).cuerpo;
    assert.equal(p.slug, "proyecto-de-prueba");
    assert.equal((await api("/api/proyectos", { m: "POST", json: { nombre: "Proyecto de prueba" } })).estado, 409);

    // Recursos: uno subido a mano, otro generado con Gemini (con referencia de estilo)
    const ana = (await api(`/api/proyectos/${p.id}/recursos`, { m: "POST", json: { tipo: "personaje", nombre: "Ana María", descripcion: "Profesora joven con gafas" } })).cuerpo;
    assert.equal(ana.nombre, "ana_maria");
    await api(`/api/recursos/${ana.id}/imagen`, { m: "POST", raw: png, tipo: "image/png" });
    const sala = (await api(`/api/proyectos/${p.id}/recursos`, { m: "POST", json: { tipo: "escenario", nombre: "Sala de clases", descripcion: "Sala luminosa", generar: true } })).cuerpo;
    assert.equal(sala.estado, "generando");
    await esperar(async () => (await api(`/api/recursos/${sala.id}`)).cuerpo.estado === "listo");
    assert.match(mock.peticiones[0].cuerpo.input[0].text, /Sala luminosa/);
    assert.equal(mock.peticiones[0].clave, "clave-falsa-de-prueba");

    // Post
    const datosPost = { slug: "primer-dia", fecha: "2027-03-01", caption: "Primer día de clases", descripcion_escena: "Ana saluda a la clase", escenario_id: sala.id, personajes: [ana.id], hora_del_dia: "día", texto_exacto: "Hello!" };
    assert.equal((await api(`/api/proyectos/${p.id}/posts`, { m: "POST", json: { ...datosPost, fecha: "2027-13-45" } })).estado, 400);
    const post = (await api(`/api/proyectos/${p.id}/posts`, { m: "POST", json: datosPost })).cuerpo;
    assert.equal(post.estado, "borrador");

    const { prompt, referencias } = (await api(`/api/posts/${post.id}/prompt`)).cuerpo;
    assert.match(prompt, /libro de texto escolar/);
    assert.match(prompt, /Referencia: Personajes\/ana_maria\.png/);
    assert.match(prompt, /Referencia: Escenarios\/sala_de_clases\.png/);
    assert.match(prompt, /"Hello!"/);
    assert.equal(referencias.length, 2);
    assert.ok(referencias.every((r) => r.existe));

    // Generar
    const antes = mock.peticiones.length;
    const gen = (await api(`/api/posts/${post.id}/generar`, { m: "POST" })).cuerpo;
    const lista = await esperar(async () => {
      const g = (await api(`/api/generaciones/${gen.id}`)).cuerpo;
      return g.estado === "listo" || g.estado === "error" ? g : null;
    });
    assert.equal(lista.estado, "listo", lista.error);
    const enviado = mock.peticiones[antes].cuerpo.input;
    assert.equal(enviado.filter((b) => b.type === "image").length, 2, "debe adjuntar personaje y escenario");
    const final = (await api(`/api/posts/${post.id}/descargar`)).cuerpo;
    const meta = await sharp(final).metadata();
    assert.deepEqual([meta.width, meta.height], [1080, 1350]);
    assert.equal((await api(`/api/posts/${post.id}`)).cuerpo.estado, "listo");
    assert.equal((await api("/api/estado")).cuerpo.usoMes, 2);

    // Regenerar deja las dos para elegir; elegir la primera
    const gen2 = (await api(`/api/posts/${post.id}/generar`, { m: "POST" })).cuerpo;
    await esperar(async () => (await api(`/api/generaciones/${gen2.id}`)).cuerpo.estado === "listo");
    const todas = (await api(`/api/posts/${post.id}/generaciones`)).cuerpo;
    assert.equal(todas.length, 2);
    assert.equal(todas.find((g) => g.elegida).id, gen.id);
    await api(`/api/generaciones/${gen2.id}/elegir`, { m: "POST" });
    assert.equal((await api(`/api/posts/${post.id}/generaciones`)).cuerpo.find((g) => g.elegida).id, gen2.id);

    // No se puede borrar un recurso en uso sin forzar
    assert.equal((await api(`/api/recursos/${ana.id}`, { m: "DELETE" })).estado, 409);
  } finally {
    limpiar();
  }
});

test("errores de Gemini se explican en español y no consumen cuota; el tope mensual se respeta", async () => {
  const { api, mock, png, esperar, limpiar } = await entorno();
  try {
    await api("/api/ajustes", { m: "PUT", json: { clave_gemini: "k", tope_mensual: 1 } });
    const p = (await api("/api/proyectos", { m: "POST", json: { nombre: "Prueba" } })).cuerpo;
    const r = (await api(`/api/proyectos/${p.id}/recursos`, { m: "POST", json: { tipo: "personaje", nombre: "uno", descripcion: "x" } })).cuerpo;
    await api(`/api/recursos/${r.id}/imagen`, { m: "POST", raw: png, tipo: "image/png" });
    const post = (await api(`/api/proyectos/${p.id}/posts`, { m: "POST", json: { slug: "a", fecha: "2027-01-01", caption: "hola", descripcion_escena: "algo", personajes: [r.id] } })).cuerpo;

    mock.modo = "402";
    const g = (await api(`/api/posts/${post.id}/generar`, { m: "POST" })).cuerpo;
    const fallida = await esperar(async () => {
      const x = (await api(`/api/generaciones/${g.id}`)).cuerpo;
      return x.estado !== "generando" ? x : null;
    });
    assert.equal(fallida.estado, "error");
    assert.match(fallida.error, /créditos de Gemini/);
    assert.equal((await api("/api/estado")).cuerpo.usoMes, 0);

    mock.modo = "ok";
    const g2 = (await api(`/api/posts/${post.id}/generar`, { m: "POST" })).cuerpo;
    await esperar(async () => (await api(`/api/generaciones/${g2.id}`)).cuerpo.estado === "listo");
    const tercero = await api(`/api/posts/${post.id}/generar`, { m: "POST" });
    assert.equal(tercero.estado, 429);
    assert.match(tercero.cuerpo.error, /tope mensual/);
  } finally {
    limpiar();
  }
});

test("sin clave de Gemini el error es claro", async () => {
  const guardada = { a: process.env.GEMINI_API_KEY, b: process.env.GOOGLE_API_KEY };
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  const { api, png, esperar, limpiar } = await entorno();
  try {
    const p = (await api("/api/proyectos", { m: "POST", json: { nombre: "Sin clave" } })).cuerpo;
    const post = (await api(`/api/proyectos/${p.id}/posts`, { m: "POST", json: { slug: "a", fecha: "2027-01-01", caption: "hola", descripcion_escena: "algo" } })).cuerpo;
    const g = (await api(`/api/posts/${post.id}/generar`, { m: "POST" })).cuerpo;
    const r = await esperar(async () => {
      const x = (await api(`/api/generaciones/${g.id}`)).cuerpo;
      return x.estado !== "generando" ? x : null;
    });
    assert.match(r.error, /clave de Gemini/);
    // Subir una ilustración a mano permite montar sin Gemini
    const s = await api(`/api/posts/${post.id}/subir-ilustracion`, { m: "POST", raw: png, tipo: "image/png" });
    assert.equal(s.estado, 201);
    assert.equal((await api(`/api/posts/${post.id}`)).cuerpo.estado, "listo");
  } finally {
    Object.assign(process.env, Object.fromEntries(Object.entries({ GEMINI_API_KEY: guardada.a, GOOGLE_API_KEY: guardada.b }).filter(([, v]) => v)));
    limpiar();
  }
});

test("carcasa: ajusta captions largos y valida colores", async () => {
  const ilustracion = await sharp({ create: { width: 800, height: 800, channels: 3, background: "#335577" } }).png().toBuffer();
  const largo = "Una frase bastante más larga que el ancho disponible de la carcasa para comprobar el ajuste de línea automático sin salirse";
  const png = await montarCarcasa({ ilustracion, caption: largo, cfg: CARCASA_BASE });
  const m = await sharp(png).metadata();
  assert.deepEqual([m.width, m.height], [1080, 1350]);
  // márgenes laterales (x<60 y x>1020) en la franja de texto no deben tener píxeles de texto claros
  const franja = await sharp(png).extract({ left: 0, top: 1090, width: 60, height: 130 }).raw().toBuffer();
  assert.ok(Math.max(...franja) < 80, "el texto no debe invadir el margen");
});

test("rechaza Host y Origin ajenos", async () => {
  const { puerto, limpiar } = await entorno();
  const pedir = (headers) =>
    new Promise((ok, fallo) => {
      const r = http.request({ host: "127.0.0.1", port: puerto, path: "/api/estado", headers }, (res) => {
        res.resume();
        res.on("end", () => ok(res.statusCode));
      });
      r.on("error", fallo);
      r.end();
    });
  try {
    assert.equal(await pedir({}), 200);
    assert.equal(await pedir({ Origin: `http://127.0.0.1:${puerto}` }), 200);
    assert.equal(await pedir({ Origin: "https://sitio-malicioso.example" }), 403);
    assert.equal(await pedir({ Origin: "null" }), 403);
    assert.equal(await pedir({ Host: "atacante.example" }), 403);
  } finally {
    limpiar();
  }
});

test("normalizarNombre", () => {
  assert.equal(normalizarNombre("  Árbol Grande.png "), "arbol_grande_png");
  assert.equal(normalizarNombre("Hermann"), "hermann");
});
