import sharp from "sharp";

/** Tamaño común de todas las imágenes de personajes y artefactos (cuadrado, PNG con transparencia). */
export const LADO = 1024;
/** Personajes: altura del dibujo, y dónde quedan los pies (desde arriba). */
const ALTO_PERSONAJE = 900;
const ANCHO_MAX_PERSONAJE = 960;
const LINEA_BASE = 992;
/** Blanco considerado fondo: los tres canales por encima de este valor. */
const UMBRAL_BLANCO = 238;

/**
 * Quita el fondo blanco conectado con el borde de la imagen (no toca blancos interiores).
 * Modifica `datos` (RGBA) in situ.
 */
function quitarFondoBlanco(datos, ancho, alto) {
  const blanco = (p) => datos[p * 4] >= UMBRAL_BLANCO && datos[p * 4 + 1] >= UMBRAL_BLANCO && datos[p * 4 + 2] >= UMBRAL_BLANCO;
  const visto = new Uint8Array(ancho * alto);
  const cola = new Int32Array(ancho * alto);
  let inicio = 0;
  let fin = 0;
  const sembrar = (p) => {
    if (!visto[p] && blanco(p)) {
      visto[p] = 1;
      cola[fin++] = p;
    }
  };
  for (let x = 0; x < ancho; x++) {
    sembrar(x);
    sembrar((alto - 1) * ancho + x);
  }
  for (let y = 0; y < alto; y++) {
    sembrar(y * ancho);
    sembrar(y * ancho + ancho - 1);
  }
  while (inicio < fin) {
    const p = cola[inicio++];
    const x = p % ancho;
    const y = (p - x) / ancho;
    if (x > 0) sembrar(p - 1);
    if (x < ancho - 1) sembrar(p + 1);
    if (y > 0) sembrar(p - ancho);
    if (y < alto - 1) sembrar(p + ancho);
  }
  for (let p = 0; p < ancho * alto; p++) if (visto[p]) datos[p * 4 + 3] = 0;
}

/** Caja que contiene los píxeles con alfa visible. */
function cajaVisible(datos, ancho, alto) {
  let x0 = ancho;
  let y0 = alto;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < alto; y++)
    for (let x = 0; x < ancho; x++)
      if (datos[(y * ancho + x) * 4 + 3] > 16) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw new Error("La imagen quedó vacía al quitar el fondo.");
  return { x0, y0, ancho: x1 - x0 + 1, alto: y1 - y0 + 1 };
}

/**
 * Deja la imagen de un recurso con el formato estándar. Devuelve un PNG.
 * - personaje: fondo transparente, recortado a la figura, a la misma altura y con los pies en la misma línea.
 * - artefacto: fondo transparente, cuadrado de 1024×1024 sin recortar la figura.
 * - escenario: sin cambios (son escenas completas, no recortes).
 */
export async function normalizarRecurso(tipo, entrada) {
  if (tipo === "escenario") return entrada;
  const { data, info } = await sharp(entrada).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: ancho, height: alto } = info;
  quitarFondoBlanco(data, ancho, alto);
  const origen = sharp(data, { raw: { width: ancho, height: alto, channels: 4 } });

  if (tipo === "artefacto") {
    return origen.resize(LADO, LADO, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  }

  const caja = cajaVisible(data, ancho, alto);
  const escala = Math.min(ALTO_PERSONAJE / caja.alto, ANCHO_MAX_PERSONAJE / caja.ancho);
  const nw = Math.round(caja.ancho * escala);
  const nh = Math.round(caja.alto * escala);
  const figura = await origen
    .extract({ left: caja.x0, top: caja.y0, width: caja.ancho, height: caja.alto })
    .resize(nw, nh, { kernel: "lanczos3" })
    .png()
    .toBuffer();
  return sharp({ create: { width: LADO, height: LADO, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: figura, left: Math.round((LADO - nw) / 2), top: LINEA_BASE - nh }])
    .png()
    .toBuffer();
}
