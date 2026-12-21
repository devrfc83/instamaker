// Estilos de arte predefinidos. Cada estilo aporta tres textos al prompt de Gemini.
export const ESTILOS_INTEGRADOS = [
  {
    nombre: "Pintura digital",
    intro:
      "Pintura digital en formato 1:1 cuadrado, con aspecto de ilustración pintada a mano, que conserve la apariencia, rasgos faciales, peinado, ropa y colores de cada personaje de las imágenes de referencia adjuntas, reinterpretándolos en un acabado pictórico. Cada personaje debe ser claramente reconocible como su imagen de referencia.",
    regla_estilo:
      "Estilo de pintura digital: pinceladas visibles y con textura, volúmenes modelados con luz y sombra suaves, iluminación cinematográfica con profundidad atmosférica, bordes suaves sin contornos negros gruesos y paleta rica y armónica.",
    tipografia:
      "letra de rotulación clara y legible, de trazo humanista y ligeramente irregular como pintada a mano, con buen contraste respecto del fondo",
  },
  {
    nombre: "Texto de libro escolar",
    intro:
      "Ilustración educativa al estilo de un libro de texto escolar, en formato 1:1 cuadrado, clara y didáctica, que conserve la apariencia, rasgos faciales y ropa de cada personaje de las imágenes de referencia adjuntas, simplificados para que un niño los entienda de inmediato. Cada personaje debe ser claramente reconocible como su imagen de referencia.",
    regla_estilo:
      "Estilo de libro de texto escolar: dibujo limpio y simple, contornos finos y uniformes, colores planos brillantes pero suaves, composición ordenada y despejada con pocos elementos, fondos sencillos y claros y objetos fáciles de identificar, sin sombras dramáticas.",
    tipografia:
      "tipografía de imprenta escolar, sans-serif redondeada, muy clara y legible, de trazo uniforme, como la de los libros de texto de primaria, con rótulos o etiquetas cuando haga falta",
  },
];

export const CARCASA_BASE = {
  ancho: 1080,
  alto: 1350,
  fondo_desde: "#0b1b31",
  fondo_hasta: "#06101d",
  grilla_color: "#8fa6ba",
  grilla_paso: 135,
  marca: [{ texto: "Mi proyecto", color: "#e4eff7" }],
  color_texto: "#e4eff7",
  borde_ilustracion: "#17383f",
  separador: "#152f3c",
  footer: "",
  color_footer: "#8fa6ba",
};
