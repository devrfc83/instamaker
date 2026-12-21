import { Archive, Pencil, Plus, RefreshCw, Save, Trash2, Upload, Wand2, X } from "lucide-react";
import { useState } from "react";
import { api } from "../api.js";
import { useApp } from "../contexto.js";
import { useCargar, useSondeo } from "../hooks.js";
import { Aviso, AreaTexto, Boton, Campo, Cargando, Entrada, Miniatura, Panel, Pestanas, SubirArchivo, Titulo } from "../components/ui.jsx";
import { SelectorRecursos } from "../components/SelectorRecursos.jsx";
import { etiquetaRecurso } from "../nombres.js";

const TIPOS = {
  personaje: { plural: "Personajes", uno: "personaje", nuevo: "Nuevo personaje", ejemplo: "Ej.: Hombre de cuerpo entero con delantal azul, pelo canoso y sonrisa amable." },
  escenario: { plural: "Escenarios", uno: "escenario", nuevo: "Nuevo escenario", ejemplo: "Ej.: Sala de clases luminosa con pupitres de madera y una pizarra verde." },
  artefacto: { plural: "Artefactos", uno: "artefacto", nuevo: "Nuevo artefacto", ejemplo: "Ej.: Mochila escolar roja con un llavero de estrella." },
};

function FormNuevo({ tipo, proyecto, todos, onListo, onCancelar }) {
  const t = TIPOS[tipo];
  const [nombre, setNombre] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [modo, setModo] = useState("generar");
  const [archivo, setArchivo] = useState(null);
  const [refs, setRefs] = useState([]);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    setOcupado(true);
    setError("");
    try {
      const r = await api.crearRecurso(proyecto.id, { tipo, nombre, descripcion, generar: modo === "generar", referencias: refs });
      if (modo === "subir" && archivo) await api.subirImagenRecurso(r.id, archivo);
      onListo();
    } catch (err) {
      setError(err.message);
      setOcupado(false);
    }
  }

  return (
    <Panel className="mb-6">
      <form onSubmit={enviar} className="space-y-4">
        <h2 className="text-xl font-semibold">{t.nuevo}</h2>
        <Campo etiqueta="Nombre" ayuda="Se guarda en minúsculas y sin tildes.">
          <Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} required autoFocus />
        </Campo>
        <Campo etiqueta="Descripción" ayuda="Entre más detalle (ropa, pelo, colores), más parecido saldrá siempre.">
          <AreaTexto value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder={t.ejemplo} required={modo === "generar"} />
        </Campo>
        <fieldset className="flex flex-wrap gap-6">
          <legend className="mb-1 text-sm font-semibold text-stone-700">¿De dónde sale la imagen?</legend>
          <label className="flex items-center gap-2"><input type="radio" name="modo" checked={modo === "generar"} onChange={() => setModo("generar")} /> La dibuja Gemini</label>
          <label className="flex items-center gap-2"><input type="radio" name="modo" checked={modo === "subir"} onChange={() => setModo("subir")} /> Subo una imagen mía</label>
        </fieldset>
        {modo === "generar" ? (
          <div>
            <p className="mb-2 text-sm font-semibold text-stone-700">Imágenes de ejemplo para copiar el estilo (opcional)</p>
            <p className="mb-2 text-sm text-stone-500">Si no eliges ninguna, se usan algunas del proyecto.</p>
            <SelectorRecursos recursos={todos.filter((r) => r.url)} seleccion={refs} onCambiar={setRefs} vacio="Aún no hay imágenes en el proyecto." />
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <SubirArchivo icono={Upload} texto="Elegir imagen…" onArchivo={setArchivo} />
            <span className="text-stone-600">{archivo ? archivo.name : "Ninguna elegida"}</span>
          </div>
        )}
        <Aviso tono="error">{error}</Aviso>
        <div className="flex gap-2">
          <Boton icono={Wand2} type="submit" variante="primario" disabled={ocupado || !nombre.trim() || (modo === "subir" && !archivo)}>
            {ocupado ? "Creando…" : modo === "generar" ? "Crear y dibujar" : "Crear"}
          </Boton>
          <Boton icono={X} onClick={onCancelar}>Cancelar</Boton>
        </div>
      </form>
    </Panel>
  );
}

function Tarjeta({ r, todos, onCambio }) {
  const [editando, setEditando] = useState(false);
  const [desc, setDesc] = useState(r.descripcion);
  const [nombreVis, setNombreVis] = useState(r.nombre_visible ?? "");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [version, setVersion] = useState(0);

  const accion = async (fn) => {
    setOcupado(true);
    setError("");
    try {
      await fn();
      await onCambio();
    } catch (e) {
      setError(e.message);
    }
    setOcupado(false);
  };

  const borrar = () =>
    accion(async () => {
      if (!window.confirm(`¿Borrar "${etiquetaRecurso(r)}" definitivamente?`)) return;
      try {
        await api.borrarRecurso(r.id, false);
      } catch (e) {
        if (e.estado !== 409) throw e;
        if (!window.confirm(`${e.message}\n\n¿Borrarlo igualmente? Los posts que lo usan perderán este elemento.`)) return;
        await api.borrarRecurso(r.id, true);
      }
    });

  const generando = r.estado === "generando";
  return (
    <li className={`overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm ${r.archivado ? "opacity-60" : ""}`}>
      <div className="relative">
        <Miniatura url={r.url && `${r.url}?v=${version}`} alt={etiquetaRecurso(r)} className="aspect-square w-full" />
        {generando && <div role="status" className="absolute inset-0 flex items-center justify-center bg-white/80 font-semibold">Dibujando…</div>}
      </div>
      <div className="space-y-2 p-3">
        <h3 className="font-semibold">{etiquetaRecurso(r)}{r.archivado ? " (archivado)" : ""}</h3>
        <p className="-mt-1 text-sm text-stone-500">Identificador: <code>{r.nombre}</code></p>
        {editando ? (
          <>
            <Campo etiqueta="Nombre para mostrar" ayuda="Cómo se llama en la app. Ej.: Ana Pérez. Si lo dejas vacío, se usa el identificador.">
              <Entrada value={nombreVis} onChange={(e) => setNombreVis(e.target.value)} />
            </Campo>
            <AreaTexto filas={4} value={desc} onChange={(e) => setDesc(e.target.value)} aria-label="Descripción" />
            <div className="flex gap-2">
              <Boton icono={Save} variante="primario" disabled={ocupado} onClick={() => accion(async () => { await api.editarRecurso(r.id, { descripcion: desc, archivado: r.archivado, nombre_visible: nombreVis }); setEditando(false); })}>Guardar</Boton>
              <Boton icono={X} onClick={() => { setEditando(false); setDesc(r.descripcion); setNombreVis(r.nombre_visible ?? ""); }}>Cancelar</Boton>
            </div>
          </>
        ) : (
          <p className="line-clamp-4 text-sm text-stone-600">{r.descripcion || "Sin descripción."}</p>
        )}
        {r.estado === "error" && <Aviso tono="error">{r.error}</Aviso>}
        <Aviso tono="error">{error}</Aviso>
        {!editando && (
          <div className="flex flex-wrap gap-2 text-sm">
            <Boton icono={Pencil} disabled={ocupado} onClick={() => setEditando(true)}>Editar</Boton>
            <Boton icono={RefreshCw} disabled={ocupado || generando || !r.descripcion} onClick={() => accion(() => api.regenerarRecurso(r.id, []))}>Volver a dibujar</Boton>
            <SubirArchivo icono={Upload} texto="Cambiar imagen" disabled={ocupado} onArchivo={(a) => accion(async () => { await api.subirImagenRecurso(r.id, a); setVersion((v) => v + 1); })} />
            <Boton icono={Archive} disabled={ocupado} onClick={() => accion(() => api.editarRecurso(r.id, { descripcion: r.descripcion, archivado: !r.archivado }))}>{r.archivado ? "Restaurar" : "Archivar"}</Boton>
            <Boton icono={Trash2} variante="peligro" disabled={ocupado} onClick={borrar}>Borrar</Boton>
          </div>
        )}
      </div>
    </li>
  );
}

export default function Biblioteca() {
  const { proyecto, refrescarEstado } = useApp();
  const [tipo, setTipo] = useState("personaje");
  const [creando, setCreando] = useState(false);
  const [verArchivados, setVerArchivados] = useState(false);
  const { datos, error, cargando, recargar } = useCargar(() => api.recursos(proyecto.id), [proyecto.id]);
  useSondeo(datos?.some((r) => r.estado === "generando"), async () => {
    await recargar(true);
    refrescarEstado();
  });

  if (cargando && !datos) return <Cargando />;
  const todos = datos ?? [];
  const visibles = todos.filter((r) => r.tipo === tipo && (verArchivados || !r.archivado));

  return (
    <div>
      <Titulo acciones={<Boton icono={Plus} variante="primario" onClick={() => setCreando(true)}>{TIPOS[tipo].nuevo}</Boton>}>Biblioteca</Titulo>
      <Pestanas opciones={Object.entries(TIPOS).map(([k, v]) => [k, `${v.plural} (${todos.filter((r) => r.tipo === k && !r.archivado).length})`])} valor={tipo} onCambiar={(t) => { setTipo(t); setCreando(false); }} />
      <Aviso tono="error">{error}</Aviso>
      {creando && <FormNuevo key={tipo} tipo={tipo} proyecto={proyecto} todos={todos} onCancelar={() => setCreando(false)} onListo={() => { setCreando(false); recargar(true); }} />}
      <label className="mb-4 flex items-center gap-2 text-stone-600">
        <input type="checkbox" checked={verArchivados} onChange={(e) => setVerArchivados(e.target.checked)} /> Mostrar archivados
      </label>
      {visibles.length === 0 ? (
        <Panel className="py-10 text-center text-stone-600">Aún no hay {TIPOS[tipo].plural.toLowerCase()} en este proyecto.</Panel>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibles.map((r) => (
            <Tarjeta key={r.id} r={r} todos={todos} onCambio={() => recargar(true)} />
          ))}
        </ul>
      )}
    </div>
  );
}
