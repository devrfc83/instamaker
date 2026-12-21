export function normalizarNombre(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s.]+/g, "_")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/_+/g, "_");
}

export const CARPETAS = { personaje: "Personajes", escenario: "Escenarios", artefacto: "Artefactos" };
export const TIPOS = Object.keys(CARPETAS);

export class ErrorHttp extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

export function requerido(cond, mensaje, estado = 400) {
  if (!cond) throw new ErrorHttp(estado, mensaje);
}

const COLOR = /^#[0-9a-fA-F]{6}$/;
export function validarCarcasa(c) {
  requerido(c && typeof c === "object", "La carcasa debe ser un objeto.");
  for (const k of ["fondo_desde", "fondo_hasta", "grilla_color", "color_texto", "borde_ilustracion", "separador", "color_footer"]) {
    requerido(COLOR.test(c[k] ?? ""), `Color inválido en '${k}' (usa formato #rrggbb).`);
  }
  requerido(Array.isArray(c.marca) && c.marca.length <= 6, "La marca debe ser una lista de hasta 6 partes.");
  for (const m of c.marca) {
    requerido(typeof m.texto === "string" && m.texto.length <= 40, "Texto de marca inválido.");
    requerido(COLOR.test(m.color ?? ""), "Color de marca inválido.");
  }
  requerido(typeof c.footer === "string" && c.footer.length <= 120, "Footer demasiado largo (máx. 120).");
  requerido(Number.isInteger(c.grilla_paso) && c.grilla_paso >= 20 && c.grilla_paso <= 600, "Paso de grilla inválido.");
  return { ...c, ancho: 1080, alto: 1350 };
}
