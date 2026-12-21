export class ErrorApi extends Error {
  constructor(mensaje, estado) {
    super(mensaje);
    this.estado = estado;
  }
}

async function pedir(ruta, { metodo = "GET", json, raw, tipo, como = "json" } = {}) {
  let r;
  try {
    r = await fetch(ruta, {
      method: metodo,
      headers: json !== undefined ? { "Content-Type": "application/json" } : tipo ? { "Content-Type": tipo } : {},
      body: json !== undefined ? JSON.stringify(json) : raw,
    });
  } catch {
    throw new ErrorApi("No se pudo conectar con InstaMaker. ¿Sigue abierta la ventana negra (terminal)?", 0);
  }
  if (!r.ok) {
    let mensaje = "Algo salió mal.";
    try {
      mensaje = (await r.json()).error || mensaje;
    } catch {}
    throw new ErrorApi(mensaje, r.status);
  }
  return como === "blob" ? r.blob() : r.json();
}

const subida = (ruta, archivo) => pedir(ruta, { metodo: "POST", raw: archivo, tipo: archivo.type || "image/png" });

export const api = {
  estado: () => pedir("/api/estado"),
  guardarAjustes: (datos) => pedir("/api/ajustes", { metodo: "PUT", json: datos }),

  estilos: () => pedir("/api/estilos"),
  crearEstilo: (e) => pedir("/api/estilos", { metodo: "POST", json: e }),
  editarEstilo: (id, e) => pedir(`/api/estilos/${id}`, { metodo: "PUT", json: e }),
  borrarEstilo: (id) => pedir(`/api/estilos/${id}`, { metodo: "DELETE" }),

  proyectos: () => pedir("/api/proyectos"),
  crearProyecto: (datos) => pedir("/api/proyectos", { metodo: "POST", json: datos }),
  editarProyecto: (id, datos) => pedir(`/api/proyectos/${id}`, { metodo: "PUT", json: datos }),
  borrarProyecto: (id, slug) => pedir(`/api/proyectos/${id}?confirmar=${encodeURIComponent(slug)}`, { metodo: "DELETE" }),
  subirLogo: (id, archivo) => subida(`/api/proyectos/${id}/logo`, archivo),
  quitarLogo: (id) => pedir(`/api/proyectos/${id}/logo`, { metodo: "DELETE" }),
  urlExportar: (id) => `/api/proyectos/${id}/exportar`,
  importarProyecto: (archivo) => pedir("/api/proyectos/importar", { metodo: "POST", raw: archivo, tipo: "application/zip" }),
  vistaPrevia: (id, carcasa, caption) =>
    pedir(`/api/proyectos/${id}/carcasa/vista-previa`, { metodo: "POST", json: { carcasa, caption }, como: "blob" }),

  recursos: (idProyecto, tipo) => pedir(`/api/proyectos/${idProyecto}/recursos${tipo ? `?tipo=${tipo}` : ""}`),
  crearRecurso: (idProyecto, datos) => pedir(`/api/proyectos/${idProyecto}/recursos`, { metodo: "POST", json: datos }),
  editarRecurso: (id, datos) => pedir(`/api/recursos/${id}`, { metodo: "PUT", json: datos }),
  subirImagenRecurso: (id, archivo) => subida(`/api/recursos/${id}/imagen`, archivo),
  regenerarRecurso: (id, referencias) => pedir(`/api/recursos/${id}/regenerar`, { metodo: "POST", json: { referencias } }),
  borrarRecurso: (id, forzar) => pedir(`/api/recursos/${id}${forzar ? "?forzar=1" : ""}`, { metodo: "DELETE" }),

  posts: (idProyecto) => pedir(`/api/proyectos/${idProyecto}/posts`),
  crearPost: (idProyecto, datos) => pedir(`/api/proyectos/${idProyecto}/posts`, { metodo: "POST", json: datos }),
  post: (id) => pedir(`/api/posts/${id}`),
  editarPost: (id, datos) => pedir(`/api/posts/${id}`, { metodo: "PUT", json: datos }),
  borrarPost: (id) => pedir(`/api/posts/${id}`, { metodo: "DELETE" }),
  promptPost: (id) => pedir(`/api/posts/${id}/prompt`),
  generar: (id) => pedir(`/api/posts/${id}/generar`, { metodo: "POST" }),
  generaciones: (id) => pedir(`/api/posts/${id}/generaciones`),
  elegir: (idGeneracion) => pedir(`/api/generaciones/${idGeneracion}/elegir`, { metodo: "POST" }),
  montar: (id) => pedir(`/api/posts/${id}/montar`, { metodo: "POST" }),
  subirIlustracion: (id, archivo) => subida(`/api/posts/${id}/subir-ilustracion`, archivo),
  urlDescarga: (id, tipo) => `/api/posts/${id}/descargar?tipo=${tipo}`,
};
