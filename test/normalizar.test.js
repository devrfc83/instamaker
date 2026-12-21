// Formato estándar de personajes y artefactos, y nombre para mostrar. Sin Gemini.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { crearApp } from "../server/app.js";
import { LADO, normalizarRecurso } from "../server/normalizar.js";

/** Figura de prueba: rectángulo de color sobre fondo blanco, con un hueco blanco encerrado. */
async function figuraSobreBlanco(ancho, alto) {
  const figura = await sharp({ create: { width: 300, height: 600, channels: 3, background: "#2060c0" } }).png().toBuffer();
  const hueco = await sharp({ create: { width: 60, height: 60, channels: 3, background: "#ffffff" } }).png().toBuffer();
  return sharp({ create: { width: ancho, height: alto, channels: 3, background: "#ffffff" } })
    .composite([
      { input: figura, left: Math.round((ancho - 300) / 2), top: 200 },
      { input: hueco, left: Math.round(ancho / 2 - 30), top: 300 },
    ])
    .jpeg()
    .toBuffer();
}

/** Caja y estado de alfa de un PNG. */
async function medir(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[(y * info.width + x) * 4 + 3] > 16) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  const alfaEsquina = data[3];
  const alfaHueco = data[((info.height / 2) * info.width + info.width / 2) * 4 + 3];
  return { ancho: info.width, alto: info.height, caja: { x0, y0, ancho: x1 - x0 + 1, alto: y1 - y0 + 1 }, alfaEsquina, alfaHueco };
}

test("personaje: JPG con fondo blanco sale como PNG transparente de 1024x1024, con la figura a 900 px y los pies en la línea base", async () => {
  const salida = await normalizarRecurso("personaje", await figuraSobreBlanco(800, 1000));
  const m = await medir(salida);
  assert.equal(await sharp(salida).metadata().then((x) => x.format), "png");
  assert.equal(m.ancho, LADO);
  assert.equal(m.alto, LADO);
  assert.equal(m.alfaEsquina, 0, "el fondo blanco del borde debe quedar transparente");
  assert.equal(m.caja.alto, 900);
  assert.equal(m.caja.y0 + m.caja.alto, 992, "los pies quedan en la línea base");
});

test("personaje: un blanco encerrado por la figura (hueco) se conserva", async () => {
  const m = await medir(await normalizarRecurso("personaje", await figuraSobreBlanco(800, 1000)));
  assert.equal(m.alfaHueco, 255, "el hueco interior no es fondo exterior");
});

test("artefacto: queda cuadrado de 1024x1024 con fondo transparente, sin recortar la figura", async () => {
  const entrada = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#ffffff" } })
    .composite([{ input: await sharp({ create: { width: 200, height: 100, channels: 3, background: "#d02020" } }).png().toBuffer(), left: 100, top: 100 }])
    .png()
    .toBuffer();
  const m = await medir(await normalizarRecurso("artefacto", entrada));
  assert.equal(m.ancho, LADO);
  assert.equal(m.alto, LADO);
  assert.equal(m.alfaEsquina, 0);
  // La figura conserva su proporción dentro del original: 200 px de 400 → 512 px de 1024.
  // Tolerancia de unos píxeles: el filtro de escalado suaviza el borde.
  assert.ok(Math.abs(m.caja.ancho - 512) <= 4, `ancho ${m.caja.ancho}`);
  assert.ok(Math.abs(m.caja.alto - 256) <= 4, `alto ${m.caja.alto}`);
});

test("escenario: se guarda tal cual", async () => {
  const entrada = await sharp({ create: { width: 640, height: 480, channels: 3, background: "#4080c0" } }).jpeg().toBuffer();
  assert.equal(await normalizarRecurso("escenario", entrada), entrada);
});

test("nombre para mostrar: se guarda, se puede cambiar y se borra con texto vacío", async () => {
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), "im-nombre-"));
  const { app, close } = crearApp({ dataDir: datos });
  const srv = app.listen(0, "127.0.0.1");
  await new Promise((ok) => srv.once("listening", ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const pedir = async (ruta, m = "GET", json) => {
    const r = await fetch(base + ruta, { method: m, headers: json ? { "Content-Type": "application/json" } : {}, body: json ? JSON.stringify(json) : undefined });
    return r.json();
  };
  try {
    const estilo = (await pedir("/api/estilos"))[0];
    const p = await pedir("/api/proyectos", "POST", { nombre: "Prueba", estilo_id: estilo.id });
    const r = await pedir(`/api/proyectos/${p.id}/recursos`, "POST", { tipo: "personaje", nombre: "ana_perez", descripcion: "Profesora.", nombre_visible: "Ana Pérez" });
    assert.equal(r.nombre_visible, "Ana Pérez");
    const cambiado = await pedir(`/api/recursos/${r.id}`, "PUT", { descripcion: "Profesora.", nombre_visible: "Dra. Pérez" });
    assert.equal(cambiado.nombre_visible, "Dra. Pérez");
    const sinCambio = await pedir(`/api/recursos/${r.id}`, "PUT", { descripcion: "Profesora nueva." });
    assert.equal(sinCambio.nombre_visible, "Dra. Pérez", "si no se envía, no se toca");
    const borrado = await pedir(`/api/recursos/${r.id}`, "PUT", { descripcion: "Profesora nueva.", nombre_visible: "   " });
    assert.equal(borrado.nombre_visible, null);
  } finally {
    srv.close();
    close();
    fs.rmSync(datos, { recursive: true, force: true });
  }
});
