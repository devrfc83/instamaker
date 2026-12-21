import { Copy, Plus, Save, Trash2, Upload, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../contexto.js";
import { ir } from "../hooks.js";
import { Aviso, AreaTexto, Boton, Campo, Entrada, Panel, Seleccion, SubirArchivo, Titulo } from "../components/ui.jsx";

const COLORES = [
  ["fondo_desde", "Fondo (arriba)"],
  ["fondo_hasta", "Fondo (abajo)"],
  ["grilla_color", "Líneas de la cuadrícula"],
  ["color_texto", "Texto bajo la ilustración"],
  ["borde_ilustracion", "Borde de la ilustración"],
  ["separador", "Línea del pie de página"],
  ["color_footer", "Texto del pie de página"],
];

function VistaPrevia({ idProyecto, carcasa, version }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState("");
  const clave = JSON.stringify(carcasa);

  useEffect(() => {
    let vivo = true;
    const t = setTimeout(async () => {
      try {
        const blob = await api.vistaPrevia(idProyecto, carcasa, "Así se verá el texto de tus posts.");
        if (!vivo) return;
        setError("");
        setUrl((anterior) => {
          if (anterior) URL.revokeObjectURL(anterior);
          return URL.createObjectURL(blob);
        });
      } catch (e) {
        if (vivo) setError(e.message);
      }
    }, 400);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [clave, version, idProyecto]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div aria-live="polite">
      <Aviso tono="error">{error}</Aviso>
      {url ? <img src={url} alt="Vista previa de la carcasa" className="mx-auto w-full max-w-sm rounded-lg border border-stone-300 shadow" /> : <p className="py-10 text-center text-stone-500">Preparando vista previa…</p>}
    </div>
  );
}

function GestorEstilos({ estilos, onCambio }) {
  const [id, setId] = useState(estilos[0]?.id);
  const actual = estilos.find((e) => e.id === id);
  const [form, setForm] = useState(actual);
  const [msg, setMsg] = useState({ tono: "", texto: "" });
  useEffect(() => setForm(estilos.find((e) => e.id === id)), [id, estilos]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const hacer = async (fn, ok) => {
    setMsg({ tono: "", texto: "" });
    try {
      await fn();
      await onCambio();
      if (ok) setMsg({ tono: "ok", texto: ok });
    } catch (e) {
      setMsg({ tono: "error", texto: e.message });
    }
  };

  async function nuevo() {
    const nombre = window.prompt("Nombre del nuevo estilo (se parte copiando el que estás viendo):");
    if (!nombre?.trim()) return;
    await hacer(async () => {
      const creado = await api.crearEstilo({ nombre: nombre.trim(), intro: form.intro, regla_estilo: form.regla_estilo, tipografia: form.tipografia });
      await onCambio();
      setId(creado.id);
    }, "Estilo creado. Ahora edita sus textos.");
  }

  if (!form) return null;
  return (
    <div className="space-y-4">
      <Campo etiqueta="Estilo que estás editando">
        <Seleccion value={id} onChange={(e) => setId(Number(e.target.value))}>
          {estilos.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
        </Seleccion>
      </Campo>
      <Aviso tono="aviso">Si cambias un estilo, cambian las próximas ilustraciones de todos los proyectos que lo usan.</Aviso>
      <Campo etiqueta="Nombre"><Entrada value={form.nombre} onChange={set("nombre")} /></Campo>
      <Campo etiqueta="Cómo es la ilustración" ayuda="Es la primera frase que lee Gemini: el tipo de dibujo (pintura, caricatura, libro escolar…) y que los personajes deben parecerse a sus fotos de referencia.">
        <AreaTexto filas={5} value={form.intro} onChange={set("intro")} />
      </Campo>
      <Campo etiqueta="Reglas del dibujo" ayuda="Detalles técnicos: tipo de línea, colores, luz, nivel de detalle.">
        <AreaTexto filas={4} value={form.regla_estilo} onChange={set("regla_estilo")} />
      </Campo>
      <Campo etiqueta="Estilo de letra dentro de la imagen" ayuda="Solo se usa si el post tiene texto exacto. Gemini imita este estilo; no carga una fuente real.">
        <AreaTexto filas={4} value={form.tipografia} onChange={set("tipografia")} />
      </Campo>
      <Aviso tono={msg.tono || "info"}>{msg.texto}</Aviso>
      <div className="flex flex-wrap gap-2">
        <Boton icono={Save} variante="primario" onClick={() => hacer(() => api.editarEstilo(id, { nombre: form.nombre, intro: form.intro, regla_estilo: form.regla_estilo, tipografia: form.tipografia }), "Estilo guardado.")}>Guardar estilo</Boton>
        <Boton icono={Copy} onClick={nuevo}>Crear estilo nuevo a partir de este</Boton>
        {!actual?.integrado && (
          <Boton icono={Trash2} variante="peligro" onClick={() => window.confirm(`¿Borrar el estilo "${actual.nombre}"?`) && hacer(async () => { await api.borrarEstilo(id); setId(estilos[0].id); })}>Borrar estilo</Boton>
        )}
      </div>
    </div>
  );
}

export default function ConfigProyecto() {
  const { proyecto, estilos, refrescarProyectos } = useApp();
  const [nombre, setNombre] = useState(proyecto.nombre);
  const [estiloId, setEstiloId] = useState(proyecto.estilo_id);
  const [carcasa, setCarcasa] = useState(proyecto.carcasa);
  const [msg, setMsg] = useState({ tono: "", texto: "" });
  const [errorLogo, setErrorLogo] = useState("");
  const [versionLogo, setVersionLogo] = useState(0);
  const [guardando, setGuardando] = useState(false);

  const estilo = estilos.find((e) => e.id === Number(estiloId));
  const set = (k, v) => setCarcasa((c) => ({ ...c, [k]: v }));
  const setMarca = (i, campo, v) => setCarcasa((c) => ({ ...c, marca: c.marca.map((m, j) => (j === i ? { ...m, [campo]: v } : m)) }));

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    setMsg({ tono: "", texto: "" });
    try {
      await api.editarProyecto(proyecto.id, { nombre, estilo_id: Number(estiloId), carcasa: { ...carcasa, grilla_paso: Number(carcasa.grilla_paso) } });
      await refrescarProyectos();
      setMsg({ tono: "ok", texto: "Proyecto guardado. Para ver el nuevo diseño en un post, usa “Volver a montar la carcasa”." });
    } catch (err) {
      setMsg({ tono: "error", texto: err.message });
    }
    setGuardando(false);
  }

  async function logo(fn) {
    setErrorLogo("");
    try {
      await fn();
      await refrescarProyectos();
      setVersionLogo((v) => v + 1);
    } catch (err) {
      setErrorLogo(err.message);
    }
  }

  async function borrarProyecto() {
    const escrito = window.prompt(`Esto borra el proyecto, sus personajes, posts e imágenes para siempre.\nPara confirmar escribe: ${proyecto.slug}`);
    if (escrito === null) return;
    try {
      await api.borrarProyecto(proyecto.id, escrito.trim());
      localStorage.removeItem("proyectoId");
      await refrescarProyectos();
      ir("posts");
    } catch (err) {
      setMsg({ tono: "error", texto: err.message });
    }
  }

  const previa = { ...carcasa, grilla_paso: Number(carcasa.grilla_paso) || 135 };

  return (
    <div>
      <Titulo>Proyecto y estilo</Titulo>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <form onSubmit={guardar} className="space-y-5">
          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">General</h2>
            <Campo etiqueta="Nombre del proyecto"><Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} required /></Campo>
            <Campo etiqueta="Estilo de dibujo">
              <Seleccion value={estiloId} onChange={(e) => setEstiloId(e.target.value)}>
                {estilos.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </Seleccion>
            </Campo>
            {estilo && <p className="rounded-lg bg-stone-100 p-3 text-sm text-stone-600">{estilo.regla_estilo}</p>}
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">Logo</h2>
            <div className="flex flex-wrap items-center gap-4">
              {proyecto.tieneLogo ? <img src={`/media/${proyecto.slug}/logo.png?v=${versionLogo}`} alt="Logo actual" className="h-20 rounded bg-stone-800 p-2" /> : <span className="text-stone-500">Este proyecto no tiene logo.</span>}
              <SubirArchivo icono={Upload} texto={proyecto.tieneLogo ? "Cambiar logo" : "Subir logo"} onArchivo={(a) => logo(() => api.subirLogo(proyecto.id, a))} />
              {proyecto.tieneLogo && <Boton icono={Trash2} variante="peligro" onClick={() => logo(() => api.quitarLogo(proyecto.id))}>Quitar logo</Boton>}
            </div>
            <Aviso tono="error">{errorLogo}</Aviso>
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">Carcasa del post</h2>
            <p className="text-sm text-stone-500">La carcasa es el marco donde se coloca la ilustración, con el logo arriba y el texto abajo. El texto del cuerpo usa la letra IBM Plex y por ahora no se puede cambiar.</p>
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold text-stone-700">Nombre junto al logo (por partes de distinto color)</legend>
              {carcasa.marca.map((m, i) => (
                <div key={i} className="flex flex-wrap items-end gap-2">
                  <Campo etiqueta={`Parte ${i + 1}`} className="min-w-40 flex-1"><Entrada value={m.texto} onChange={(e) => setMarca(i, "texto", e.target.value)} /></Campo>
                  <Campo etiqueta="Color"><input type="color" className="h-11 w-16 rounded border border-stone-300" value={m.color} onChange={(e) => setMarca(i, "color", e.target.value)} /></Campo>
                  <Boton icono={X} variante="peligro" onClick={() => set("marca", carcasa.marca.filter((_, j) => j !== i))} aria-label={`Quitar parte ${i + 1}`}>Quitar</Boton>
                </div>
              ))}
              {carcasa.marca.length < 6 && <Boton icono={Plus} onClick={() => set("marca", [...carcasa.marca, { texto: "", color: "#e4eff7" }])}>Agregar parte</Boton>}
            </fieldset>
            <Campo etiqueta="Texto del pie de página"><Entrada value={carcasa.footer} onChange={(e) => set("footer", e.target.value)} maxLength={120} /></Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              {COLORES.map(([k, etiqueta]) => (
                <Campo key={k} etiqueta={etiqueta}><input type="color" className="h-11 w-full rounded border border-stone-300" value={carcasa[k]} onChange={(e) => set(k, e.target.value)} /></Campo>
              ))}
              <Campo etiqueta="Tamaño de los cuadros de la cuadrícula (px)"><Entrada type="number" min="20" max="600" value={carcasa.grilla_paso} onChange={(e) => set("grilla_paso", e.target.value)} /></Campo>
            </div>
          </Panel>

          <Aviso tono={msg.tono || "info"}>{msg.texto}</Aviso>
          <Boton icono={Save} type="submit" variante="primario" disabled={guardando}>{guardando ? "Guardando…" : "Guardar proyecto"}</Boton>
        </form>

        <aside className="lg:sticky lg:top-4 lg:self-start">
          <Panel>
            <h2 className="mb-3 text-lg font-semibold">Vista previa</h2>
            <VistaPrevia idProyecto={proyecto.id} carcasa={previa} version={versionLogo} />
          </Panel>
        </aside>
      </div>

      <Panel className="mt-8">
        <h2 className="mb-4 text-lg font-semibold">Estilos de dibujo</h2>
        <GestorEstilos estilos={estilos} onCambio={refrescarProyectos} />
      </Panel>

      <Panel className="mt-8 border-red-200">
        <h2 className="mb-2 text-lg font-semibold text-red-800">Zona delicada</h2>
        <Boton icono={Trash2} variante="peligro" onClick={borrarProyecto}>Borrar este proyecto</Boton>
      </Panel>
    </div>
  );
}
