/** Nombre que ve la persona en la app: el que escribió en "Nombre para mostrar" o, si no hay, el identificador con mayúscula inicial. */
export function etiquetaRecurso(r) {
  if (r.nombre_visible) return r.nombre_visible;
  const texto = r.nombre.replaceAll("_", " ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
