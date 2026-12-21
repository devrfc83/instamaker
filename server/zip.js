import zlib from "node:zlib";

// ZIP mínimo (sin zip64, sin cifrado, sin comentarios) para exportar e importar proyectos.
// Node no trae un creador de ZIP, así que se escribe aquí para no añadir dependencias.

const FIRMA_LOCAL = 0x04034b50;
const FIRMA_CENTRAL = 0x02014b50;
const FIRMA_FIN = 0x06054b50;
const MAX_DESCOMPRIMIDO = 1024 * 1024 * 1024; // 1 GiB: evita archivos que se expanden sin límite.

/** entradas: [{ nombre: "carpeta/archivo.png", datos: Buffer }] -> Buffer del ZIP. */
export function crearZip(entradas) {
  const locales = [];
  const centrales = [];
  let offset = 0;
  for (const { nombre, datos } of entradas) {
    const nom = Buffer.from(nombre, "utf8");
    const comprimido = zlib.deflateRawSync(datos);
    const crc = zlib.crc32(datos);

    const cab = Buffer.alloc(30);
    cab.writeUInt32LE(FIRMA_LOCAL, 0);
    cab.writeUInt16LE(20, 4); // versión necesaria
    cab.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    cab.writeUInt16LE(8, 8); // deflate
    cab.writeUInt32LE(crc, 14);
    cab.writeUInt32LE(comprimido.length, 18);
    cab.writeUInt32LE(datos.length, 22);
    cab.writeUInt16LE(nom.length, 26);
    const local = Buffer.concat([cab, nom, comprimido]);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(FIRMA_CENTRAL, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(8, 10);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(comprimido.length, 20);
    cen.writeUInt32LE(datos.length, 24);
    cen.writeUInt16LE(nom.length, 28);
    cen.writeUInt32LE(offset, 42);
    centrales.push(cen, nom);

    locales.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(FIRMA_FIN, 0);
  fin.writeUInt16LE(entradas.length, 8);
  fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(central.length, 12);
  fin.writeUInt32LE(offset, 16);
  return Buffer.concat([...locales, central, fin]);
}

/** Buffer de un ZIP -> Map(nombre -> Buffer). Lanza Error si el archivo está dañado o es sospechoso. */
export function leerZip(buf) {
  const fin = buf.length - 22;
  if (fin < 0 || buf.readUInt32LE(fin) !== FIRMA_FIN) throw new Error("ZIP sin registro final.");
  const n = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);
  const archivos = new Map();
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== FIRMA_CENTRAL) throw new Error("Directorio ZIP dañado.");
    const metodo = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const xlen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const nombre = buf.toString("utf8", p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;

    if (nombre.endsWith("/")) continue; // carpetas
    if (nombre.startsWith("/") || nombre.includes("\\") || nombre.split("/").some((x) => x === "" || x === "..")) {
      throw new Error(`Ruta no permitida en el ZIP: ${nombre}`);
    }
    total += usize;
    if (total > MAX_DESCOMPRIMIDO) throw new Error("El contenido descomprimido es demasiado grande.");

    if (buf.readUInt32LE(off) !== FIRMA_LOCAL) throw new Error("Entrada ZIP dañada.");
    const ini = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    if (ini + csize > buf.length) throw new Error("Entrada ZIP truncada.");
    const comprimido = buf.subarray(ini, ini + csize);
    let datos;
    if (metodo === 0) datos = comprimido;
    else if (metodo === 8) datos = zlib.inflateRawSync(comprimido, { maxOutputLength: MAX_DESCOMPRIMIDO });
    else throw new Error(`Método de compresión no soportado: ${metodo}`);
    if (datos.length !== usize || zlib.crc32(datos) !== crc) throw new Error(`Contenido dañado: ${nombre}`);
    archivos.set(nombre, datos);
  }
  return archivos;
}
