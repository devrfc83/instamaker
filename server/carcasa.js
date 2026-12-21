import opentype from "opentype.js";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// IBM Plex desde @fontsource (versión WOFF del subconjunto latino, que cubre el español).
// opentype.js no lee WOFF2, por eso se usan los .woff.
const FUENTES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@fontsource");
const ARCHIVOS = {
  sans: "ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff",
  serif_bold: "ibm-plex-serif/files/ibm-plex-serif-latin-700-normal.woff",
  mono: "ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff",
};
const cache = {};
function fuente(clave) {
  if (!cache[clave]) {
    const b = fs.readFileSync(path.join(FUENTES_DIR, ARCHIVOS[clave]));
    cache[clave] = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  return cache[clave];
}

const ancho = (f, texto, size, tracking = 0) =>
  f.getAdvanceWidth(texto, size, { kerning: true }) + tracking * [...texto].length;

function avanceChars(f, texto, size, tracking) {
  let w = 0;
  for (const ch of texto) w += f.getAdvanceWidth(ch, size) + tracking;
  return w;
}

/** Mismo criterio que Pillow: ascent/descent = ceil de las métricas escaladas. */
function metricas(f, size) {
  const k = size / f.unitsPerEm;
  return { ascent: Math.ceil(f.ascender * k), descent: Math.ceil(-f.descender * k) };
}

/** Texto como trazados SVG (sin depender de fuentes del sistema). y = línea base. */
function trazado(f, texto, x, y, size, color, tracking = 0) {
  if (!tracking) return `<path d="${f.getPath(texto, x, y, size, { kerning: true }).toPathData(2)}" fill="${color}"/>`;
  let cx = x;
  let d = "";
  for (const ch of texto) {
    d += f.getPath(ch, cx, y, size, { kerning: false }).toPathData(2);
    cx += f.getAdvanceWidth(ch, size) + tracking;
  }
  return `<path d="${d}" fill="${color}"/>`;
}

function ajustarLineas(texto, f) {
  const crudas = texto.trim().split(/\r?\n/);
  const largoMax = Math.max(0, ...crudas.map((l) => [...l].length));
  const base = largoMax <= 50 ? 34 : 28;
  const MAX_ANCHO = 1080 - 2 * 76;
  const MAX_ALTO = 144;
  for (const size of [base, ...[28, 24, 20].filter((s) => s < base)]) {
    const lineas = [];
    for (const cruda of crudas) {
      let actual = "";
      for (const palabra of cruda.split(/\s+/).filter(Boolean)) {
        const prueba = actual ? `${actual} ${palabra}` : palabra;
        if (actual && ancho(f, prueba, size) > MAX_ANCHO) {
          lineas.push(actual);
          actual = palabra;
        } else actual = prueba;
      }
      lineas.push(actual);
    }
    const lh = Math.round(size * 1.5);
    if (lineas.length * lh <= MAX_ALTO || size === 20) return { lineas, size, lh };
  }
}

async function fondoSvg(cfg) {
  const { ancho: W, alto: H } = cfg;
  let grilla = "";
  for (let x = 0; x < W; x += cfg.grilla_paso) grilla += `<rect x="${x}" y="0" width="1" height="${H}"/>`;
  for (let y = 0; y < H; y += cfg.grilla_paso) grilla += `<rect x="0" y="${y}" width="${W}" height="1"/>`;
  return `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cfg.fondo_desde}"/><stop offset="1" stop-color="${cfg.fondo_hasta}"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#g)"/>
<g fill="${cfg.grilla_color}" fill-opacity="0.045">${grilla}</g>`;
}

/**
 * Monta ilustración + texto en la carcasa 1080x1350. Devuelve un Buffer PNG.
 * ilustracion: ruta o Buffer; logo: ruta o Buffer o null.
 */
export async function montarCarcasa({ ilustracion, caption, cfg, logo = null }) {
  const W = cfg.ancho;
  const H = cfg.alto;
  const fondo = await fondoSvg(cfg);
  const partes = [];
  const composites = [];

  // Header: logo 112px de alto dentro de una banda de 120px (top 68, centro 128)
  let marcaX = 76;
  if (logo) {
    const logoBuf = await sharp(logo).resize({ height: 112 }).png().toBuffer();
    const meta = await sharp(logoBuf).metadata();
    composites.push({ input: logoBuf, left: 76, top: 68 + Math.floor((120 - 112) / 2) });
    marcaX = 76 + meta.width + 14;
  }
  const fMarca = fuente("serif_bold");
  const mm = metricas(fMarca, 48);
  const baseMarca = 128 - Math.round((mm.ascent + mm.descent) / 2) + mm.ascent;
  const tracking = 48 * 0.0225;
  let x = marcaX;
  for (const parte of cfg.marca) {
    if (!parte.texto) continue;
    partes.push(trazado(fMarca, parte.texto, x, baseMarca, 48, parte.color, tracking));
    x += avanceChars(fMarca, parte.texto, 48, tracking);
  }

  // Cuerpo: ilustración 800x800 + caption centrado
  const fSans = fuente("sans");
  const { lineas, size, lh } = ajustarLineas(caption, fSans);
  const margenP = lineas.length ? 36 : 0;
  const altoBloque = 800 + margenP + lineas.length * lh;
  const mainAlto = H - 240 - 130;
  const bloqueY = 240 + Math.floor((mainAlto - altoBloque) / 2);
  const imgX = Math.floor((W - 800) / 2);

  const mascara = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" rx="22" fill="#fff"/></svg>`);
  const ilus = await sharp(ilustracion)
    .flatten({ background: "#ffffff" })
    .resize(800, 800, { fit: "cover", kernel: "lanczos3" })
    .ensureAlpha()
    .composite([{ input: mascara, blend: "dest-in" }])
    .png()
    .toBuffer();
  composites.push({ input: ilus, left: imgX, top: bloqueY });
  partes.push(`<rect x="${imgX + 0.5}" y="${bloqueY + 0.5}" width="799" height="799" rx="22" fill="none" stroke="${cfg.borde_ilustracion}" stroke-width="1"/>`);

  const mp = metricas(fSans, size);
  const texto0 = bloqueY + 800 + margenP;
  lineas.forEach((linea, i) => {
    const centro = texto0 + i * lh + Math.floor(lh / 2);
    const top = centro - Math.round((mp.ascent + mp.descent) / 2);
    const w = ancho(fSans, linea, size);
    partes.push(trazado(fSans, linea, (W - w) / 2, top + mp.ascent, size, cfg.color_texto));
  });

  // Footer
  const footerY = H - 104;
  partes.push(`<rect x="76" y="${footerY}" width="${W - 152}" height="1" fill="${cfg.separador}"/>`);
  if (cfg.footer) {
    const fMono = fuente("mono");
    const mf = metricas(fMono, 20);
    const w = ancho(fMono, cfg.footer, 20);
    const top = footerY + 52 - Math.round((mf.ascent + mf.descent) / 2);
    partes.push(trazado(fMono, cfg.footer, (W - w) / 2, top + mf.ascent, 20, cfg.color_footer));
  }

  const envolver = (c) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${c}</svg>`);
  return sharp(envolver(fondo))
    .composite([...composites, { input: envolver(partes.join("")), left: 0, top: 0 }])
    .removeAlpha()
    .png()
    .toBuffer();
}
