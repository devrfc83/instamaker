import sharp from "sharp";
import fs from "node:fs";

export class ErrorGemini extends Error {}

export async function aJpegB64(entrada, maxDim = 1152) {
  const buf = await sharp(entrada)
    .flatten({ background: "#ffffff" })
    .resize({ width: maxDim, height: maxDim, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 92 })
    .toBuffer();
  return { mime_type: "image/jpeg", data: buf.toString("base64") };
}

const PATRON_REF = /(?:Personajes|Escenarios|Artefactos)\/[\w .-]+\.(?:png|jpg|jpeg)/g;

/** Rutas "Personajes/x.png" nombradas en el prompt, sin repetir, en orden. */
export function rutasReferencia(prompt) {
  return [...new Set(prompt.match(PATRON_REF) ?? [])];
}

/** Bloques de entrada para Gemini: una imagen por cada referencia nombrada en el prompt. */
export async function bloquesReferencia(prompt, resolver) {
  const bloques = [];
  for (const rel of rutasReferencia(prompt)) {
    const abs = resolver(rel);
    if (!abs || !fs.existsSync(abs)) throw new ErrorGemini(`No existe la imagen de referencia: ${rel}`);
    const img = await aJpegB64(abs);
    bloques.push({ type: "text", text: `Reference image ${rel}:` }, { type: "image", ...img });
  }
  return bloques;
}

export function buscarImagen(nodo) {
  let hallado = null;
  if (nodo && typeof nodo === "object" && !Array.isArray(nodo)) {
    if (nodo.type === "image" && nodo.data) return nodo;
    nodo = Object.values(nodo);
  }
  if (Array.isArray(nodo)) for (const h of nodo) hallado = buscarImagen(h) ?? hallado;
  return hallado;
}

export function mensajeAmigable(estado, cuerpo) {
  if (estado === 402) return "Se agotaron los créditos de Gemini. Recarga saldo en Google AI Studio (aistudio.google.com/billing) y vuelve a intentar.";
  if (estado === 401 || estado === 403) return "Gemini rechazó la clave. Revisa la clave de API en Ajustes.";
  if (estado === 429) return "Gemini recibió demasiadas solicitudes. Espera un minuto y vuelve a intentar.";
  return `Gemini respondió con error ${estado}: ${String(cuerpo).slice(0, 300)}`;
}

export async function generarImagen({ clave, modelo, prompt, bloques = [], baseUrl, fetchFn = fetch }) {
  if (!clave) throw new ErrorGemini("Falta la clave de Gemini. Pégala en Ajustes.");
  const cuerpo = {
    model: modelo,
    input: [{ type: "text", text: prompt }, ...bloques],
    response_format: { type: "image", aspect_ratio: "1:1" },
  };
  let r;
  try {
    r = await fetchFn(`${baseUrl}/v1beta/interactions`, {
      method: "POST",
      headers: { "x-goog-api-key": clave, "Content-Type": "application/json", "Api-Revision": "2026-05-20" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(300_000),
    });
  } catch (e) {
    throw new ErrorGemini(`No se pudo contactar a Gemini: ${e.message}`);
  }
  const texto = await r.text();
  if (!r.ok) throw new ErrorGemini(mensajeAmigable(r.status, texto));
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    throw new ErrorGemini("Gemini devolvió una respuesta ilegible.");
  }
  const salida = (json.steps ?? []).filter((s) => s.type === "model_output");
  const img = buscarImagen(salida);
  if (!img) throw new ErrorGemini(`Gemini no devolvió imagen: ${texto.slice(0, 300)}`);
  return { buffer: Buffer.from(img.data, "base64"), mime: img.mime_type };
}

export const extensionDe = (mime) => (mime === "image/png" ? "png" : "jpg");
