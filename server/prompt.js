import { CARPETAS } from "./util.js";

export const ruta = (tipo, r) => `${CARPETAS[tipo]}/${r.imagen}`;

const DESC_DIA =
  "Escena diurna: luz natural brillante, cielo soleado y despejado visible en ventanas/exterior, iluminación cálida de día.";
const DESC_NOCHE =
  "Escena nocturna: cielo oscuro visible en ventanas/exterior, farolas iluminadas o iluminación artificial cálida en interior, atmósfera de noche/anochecer (adapta la iluminación del escenario a la noche manteniendo el mismo ambiente).";

/**
 * Construye el prompt de ilustración.
 * post: {descripcion_escena, texto_y_objetos, texto_exacto, hora_del_dia}
 * personajes/artefactos: recursos con imagen (en orden); escenario: recurso o null.
 */
export function construirPrompt({ estilo, post, personajes = [], escenario = null, artefactos = [] }) {
  const l = [estilo.intro, ""];

  for (const p of personajes.filter((p) => p.imagen)) {
    l.push("Personaje:", `- ${p.descripcion} Referencia: ${ruta("personaje", p)}`, "");
  }

  if (escenario?.imagen) {
    l.push(
      "Escenario / ambiente de fondo:",
      `- Haz coincidir el ambiente de fondo, distribución, arquitectura, muebles y estilo de la imagen de referencia del escenario adjunta. Referencia: ${ruta("escenario", escenario)}`,
      "",
    );
  }

  if (artefactos.length) {
    l.push("Objetos/artefactos a incluir:");
    for (const a of artefactos) l.push(`- ${a.nombre}` + (a.imagen ? ` Referencia: ${ruta("artefacto", a)}` : ""));
    l.push("");
  }

  const hora = String(post.hora_del_dia ?? "").trim().toLowerCase();
  if (hora) {
    l.push("Hora del día e iluminación:", `- ${hora === "día" ? DESC_DIA : DESC_NOCHE}`, "");
  }

  const exacto = String(post.texto_exacto ?? "").trim();
  const reglaTexto = exacto
    ? `- Renderiza SOLO este texto exacto en la tipografía descrita arriba, sin agregar palabras extra ni placeholders: "${exacto}"`
    : "- No renderices ningún texto en absoluto.";

  l.push(
    "Escena y acción:",
    `- ${post.descripcion_escena ?? ""}`,
    "",
    "Texto y objetos en la escena:",
    `- ${post.texto_y_objetos || "ninguno"}`,
    "",
    "Reglas estrictas:",
    `- ${estilo.regla_estilo}`,
    "- No agregues texto no solicitado, marcas de agua ni gente de fondo extra.",
    `- Todo texto renderizado en la escena debe usar ${estilo.tipografia}.`,
    reglaTexto,
  );
  return l.join("\n");
}

export function promptRecurso({ tipo, descripcion, estilo }) {
  if (tipo === "personaje") {
    return `Crea un PNG 1:1 cuadrado de personaje DE CUERPO ENTERO que coincida exactamente con el estilo artístico, proporciones, rasgos faciales y paleta de colores de las referencias adjuntas.

Estilo: ${estilo.regla_estilo}

Personaje a crear:
- ${descripcion}

Requisitos estrictos:
- El personaje DEBE ser DE CUERPO ENTERO (de pies a cabeza, incluyendo la parte inferior del cuerpo completa)
- FONDO BLANCO SÓLIDO (sin elementos del background, solo el personaje sobre blanco)
- Haz coincidir las proporciones EXACTAS, peso de línea, técnica de sombreado y paleta de colores de las referencias adjuntas
- Ropa de color sólido simple o sombreado natural (evita patrones complejos)
- El personaje debe ser reconocible como perteneciendo al mismo universo artístico que las referencias adjuntas
- No renderices ningún texto

Importante: Este personaje será usado en escenas con otros personajes referenciados. DEBE tener consistencia visual con ellos en términos de estilo artístico, proporciones y paleta de colores. NO incluyas fondos, escenarios, ni elementos decorativos - solo el personaje completo sobre fondo blanco.`;
  }
  if (tipo === "escenario") {
    return `Crea una ilustración 2D de fondo/escenario en formato 1:1 cuadrado, que coincida con el estilo artístico y paleta de colores de las imágenes de referencia adjuntas.

Estilo: ${estilo.regla_estilo}

Escena a crear:
- ${descripcion}

Requisitos:
- Genera SOLO el ambiente, sin personajes ni gente.
- La escena debe ser un fondo completo donde los personajes puedan ser colocados e interactuar.
- Incluye muebles, arquitectura, naturaleza u objetos que definan el ambiente.
- Con profundidad e interés visual, y composición que deje espacio para que los personajes se posicionen naturalmente.
- No renderices ningún texto.`;
  }
  return `Crea una ilustración PNG 1:1 cuadrada de un artefacto/objeto que coincida con el estilo y la paleta de colores de las imágenes de referencia adjuntas.

Estilo: ${estilo.regla_estilo}

Objeto a crear:
- ${descripcion}

Requisitos:
- Haz coincidir el estilo artístico exacto, peso de línea, sombreado y paleta de colores de las referencias adjuntas.
- El objeto debe estar centrado y ser reutilizable como activo en varias escenas.
- FONDO BLANCO SÓLIDO, sin otros elementos.
- No renderices ningún texto.`;
}
