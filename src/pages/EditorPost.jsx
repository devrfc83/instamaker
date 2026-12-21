import { ArrowLeft, Check, Layers, Save, Trash2, Upload, Wand2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../contexto.js";
import { ir, useCargar, useSondeo } from "../hooks.js";
import { Aviso, AreaTexto, Boton, Campo, Cargando, Entrada, Insignia, Miniatura, Panel, Seleccion, SubirArchivo, Titulo } from "../components/ui.jsx";
import { SelectorRecursos } from "../components/SelectorRecursos.jsx";

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const VACIO = { slug: "", fecha: hoy(), caption: "", hora_del_dia: "", descripcion_escena: "", texto_y_objetos: "", texto_exacto: "", escenario_id: null, personajes: [], artefactos: [] };

const aFormulario = (p) => ({
  slug: p.slug, fecha: p.fecha, caption: p.caption, hora_del_dia: p.hora_del_dia ?? "", descripcion_escena: p.descripcion_escena,
  texto_y_objetos: p.texto_y_objetos, texto_exacto: p.texto_exacto, escenario_id: p.escenario_id ?? null,
  personajes: p.personajes, artefactos: p.artefactos,
});

function Historial({ idPost, generaciones, onCambio, onError, version }) {
  const [ocupado, setOcupado] = useState(false);
  const accion = async (fn) => {
    setOcupado(true);
    onError("");
    try {
      await fn();
      await onCambio();
    } catch (e) {
      onError(e.message);
    }
    setOcupado(false);
  };
  if (!generaciones.length) return <p className="text-stone-500">Todavía no hay ilustraciones. Pulsa “Generar ilustración”.</p>;
  return (
    <ul className="space-y-4">
      {generaciones.map((g) => (
        <li key={g.id} className={`rounded-lg border p-3 ${g.elegida ? "border-teal-500 bg-teal-50" : "border-stone-200"}`}>
          <div className="flex gap-3">
            <Miniatura url={g.url && `${g.url}?v=${version}`} alt={`Ilustración ${g.id}`} className="h-28 w-28 shrink-0 rounded-lg" />
            <div className="min-w-0 space-y-2">
              <p className="text-sm text-stone-500">{g.creada}{g.elegida ? " · Elegida" : ""}</p>
              {g.estado === "generando" && <p role="status" className="font-medium text-amber-800">Dibujando… puede tardar un minuto.</p>}
              {g.estado === "error" && <Aviso tono="error">{g.error}</Aviso>}
              {g.estado === "listo" && g.error && <Aviso tono="aviso">{g.error}</Aviso>}
              {g.estado === "listo" && !g.elegida && <Boton icono={Check} disabled={ocupado} onClick={() => accion(() => api.elegir(g.id))}>Elegir esta</Boton>}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function EditorPost({ idPost }) {
  const { proyecto, estado, refrescarEstado } = useApp();
  const esNuevo = idPost === "nuevo";
  const [f, setF] = useState(VACIO);
  const [snapshot, setSnapshot] = useState(JSON.stringify(VACIO));
  const [postId, setPostId] = useState(esNuevo ? null : Number(idPost));
  const [postEstado, setPostEstado] = useState("borrador");
  const [msg, setMsg] = useState({ tono: "", texto: "" });
  const [errorGen, setErrorGen] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [version, setVersion] = useState(0);

  const recursos = useCargar(() => api.recursos(proyecto.id), [proyecto.id]);
  const cargaPost = useCargar(async () => {
    if (esNuevo) return null;
    const p = await api.post(idPost);
    const form = aFormulario(p);
    setF(form);
    setSnapshot(JSON.stringify(form));
    setPostEstado(p.estado);
    return p;
  }, [idPost]);
  const prompt = useCargar(() => (postId ? api.promptPost(postId) : null), [postId]);
  const gens = useCargar(() => (postId ? api.generaciones(postId) : []), [postId]);

  const hayGenerando = gens.datos?.some((g) => g.estado === "generando");
  useSondeo(hayGenerando, async () => {
    await gens.recargar(true);
    const p = await api.post(postId);
    setPostEstado(p.estado);
    setVersion((v) => v + 1);
    refrescarEstado();
  });

  const sucio = JSON.stringify(f) !== snapshot;
  const set = (campo) => (e) => setF((x) => ({ ...x, [campo]: e.target.value }));

  const listos = useMemo(() => (recursos.datos ?? []).filter((r) => !r.archivado && r.url && r.estado === "listo"), [recursos.datos]);
  const personajes = listos.filter((r) => r.tipo === "personaje");
  const escenarios = listos.filter((r) => r.tipo === "escenario");
  const artefactos = listos.filter((r) => r.tipo === "artefacto");

  async function guardar() {
    setGuardando(true);
    setMsg({ tono: "", texto: "" });
    try {
      const datos = { ...f, hora_del_dia: f.hora_del_dia || "" };
      let p;
      if (postId) p = await api.editarPost(postId, datos);
      else {
        p = await api.crearPost(proyecto.id, datos);
        setPostId(p.id);
        history.replaceState(null, "", `#/posts/${p.id}`);
      }
      setSnapshot(JSON.stringify(f));
      setPostEstado(p.estado);
      setMsg({ tono: "ok", texto: "Post guardado." });
      prompt.recargar(true);
      setGuardando(false);
      return p;
    } catch (e) {
      setMsg({ tono: "error", texto: e.message });
      setGuardando(false);
      return null;
    }
  }

  async function generar() {
    setErrorGen("");
    const p = sucio || !postId ? await guardar() : { id: postId };
    if (!p) return;
    try {
      await api.generar(p.id);
      await gens.recargar(true);
      setPostEstado("generando");
    } catch (e) {
      setErrorGen(e.message);
    }
  }

  const accion = async (fn, textoOk) => {
    setErrorGen("");
    try {
      await fn();
      await gens.recargar(true);
      const p = await api.post(postId);
      setPostEstado(p.estado);
      setVersion((v) => v + 1);
      if (textoOk) setMsg({ tono: "ok", texto: textoOk });
    } catch (e) {
      setErrorGen(e.message);
    }
  };

  async function borrar() {
    if (!window.confirm("¿Borrar este post y todas sus ilustraciones? No se puede deshacer.")) return;
    try {
      await api.borrarPost(postId);
      ir("posts");
    } catch (e) {
      setMsg({ tono: "error", texto: e.message });
    }
  }

  if ((cargaPost.cargando && !esNuevo && !cargaPost.datos) || recursos.cargando) return <Cargando />;
  const elegida = gens.datos?.find((g) => g.elegida);
  const topeAlcanzado = estado && estado.tope > 0 && estado.usoMes >= estado.tope;

  return (
    <div>
      <Titulo
        acciones={
          <>
            <Boton icono={ArrowLeft} onClick={() => ir("posts")}>Volver</Boton>
            {postId && <Boton icono={Trash2} variante="peligro" onClick={borrar}>Borrar post</Boton>}
          </>
        }
      >
        {postId ? <>Post {f.slug} <Insignia estado={postEstado} /></> : "Nuevo post"}
      </Titulo>
      <Aviso tono="error">{cargaPost.error || recursos.error}</Aviso>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">1. Datos del post</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo etiqueta="Identificador" ayuda={postId ? "No se puede cambiar." : "Un nombre corto, sin espacios. Ej.: primer-dia"}>
                <Entrada value={f.slug} onChange={set("slug")} disabled={Boolean(postId)} />
              </Campo>
              <Campo etiqueta="Fecha de publicación">
                <Entrada type="date" value={f.fecha} onChange={set("fecha")} />
              </Campo>
            </div>
            <Campo etiqueta="Texto que aparece bajo la ilustración" ayuda="Se escribe en la carcasa, con letra perfecta. Una línea por renglón.">
              <AreaTexto value={f.caption} onChange={set("caption")} />
            </Campo>
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">2. Quiénes salen</h2>
            <SelectorRecursos recursos={personajes} seleccion={f.personajes} onCambiar={(v) => setF((x) => ({ ...x, personajes: v }))} vacio={<>No hay personajes con imagen. Créalos en la <a className="underline" href="#/biblioteca">Biblioteca</a>.</>} />
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">3. Dónde ocurre</h2>
            <SelectorRecursos multiple={false} recursos={escenarios} seleccion={f.escenario_id ? [f.escenario_id] : []} onCambiar={(v) => setF((x) => ({ ...x, escenario_id: v[0] ?? null }))} vacio="No hay escenarios con imagen." />
            <Campo etiqueta="Hora del día">
              <Seleccion value={f.hora_del_dia} onChange={set("hora_del_dia")}>
                <option value="">No especificar</option>
                <option value="día">Día</option>
                <option value="noche">Noche</option>
              </Seleccion>
            </Campo>
            {artefactos.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-semibold text-stone-700">Objetos que deben aparecer</p>
                <SelectorRecursos recursos={artefactos} seleccion={f.artefactos} onCambiar={(v) => setF((x) => ({ ...x, artefactos: v }))} />
              </div>
            )}
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">4. Qué pasa</h2>
            <Campo etiqueta="Descripción de la escena y la acción" ayuda="Quién hace qué, dónde están, cómo se sienten.">
              <AreaTexto filas={5} value={f.descripcion_escena} onChange={set("descripcion_escena")} />
            </Campo>
            <Campo etiqueta="Carteles, muebles u objetos extra (opcional)">
              <AreaTexto value={f.texto_y_objetos} onChange={set("texto_y_objetos")} />
            </Campo>
            <Campo etiqueta="Texto exacto dentro de la imagen (opcional)" ayuda="Por ejemplo lo que dicen en un globo. Gemini imita la letra, así que revisa que no tenga errores. Déjalo vacío si no quieres texto.">
              <AreaTexto value={f.texto_exacto} onChange={set("texto_exacto")} />
            </Campo>
          </Panel>

          <div className="sticky bottom-0 -mx-1 space-y-3 border-t border-stone-200 bg-white/95 p-3 backdrop-blur max-md:bottom-16 rounded-t-2xl">
            <Aviso tono={msg.tono || "info"}>{msg.texto}</Aviso>
            <div className="flex flex-wrap gap-2">
              <Boton icono={Save} variante="primario" onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : sucio || !postId ? "Guardar post" : "Guardado"}</Boton>
              <Boton icono={Wand2} variante="primario" onClick={generar} disabled={guardando || hayGenerando || topeAlcanzado}>
                {hayGenerando ? "Dibujando…" : "Generar ilustración"}
              </Boton>
            </div>
            {topeAlcanzado && <Aviso tono="aviso">Alcanzaste el tope mensual de {estado.tope} ilustraciones. Súbelo en Ajustes para seguir.</Aviso>}
          </div>
        </div>

        <div className="space-y-5">
          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold">Resultado</h2>
            <Aviso tono="error">{errorGen}</Aviso>
            {elegida?.finalUrl && (
              <figure>
                <img src={`${elegida.finalUrl}?v=${version}`} alt="Post terminado" className="mx-auto max-h-[32rem] rounded-lg border border-stone-200" />
                <figcaption className="mt-2 text-center text-sm text-stone-500">Así se verá en Instagram (1080 × 1350)</figcaption>
              </figure>
            )}
            {elegida && (
              <div className="flex flex-wrap gap-2">
                <a className="inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800" href={api.urlDescarga(postId, "final")}>Descargar post terminado</a>
                <a className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 py-2 font-medium hover:bg-stone-100" href={api.urlDescarga(postId, "caricatura")}>Descargar solo la ilustración</a>
                <Boton icono={Layers} onClick={() => accion(() => api.montar(postId), "Carcasa montada de nuevo con el texto y diseño actuales.")}>Volver a montar la carcasa</Boton>
              </div>
            )}
            {postId && (
              <div className="flex flex-wrap items-center gap-3">
                <SubirArchivo icono={Upload} texto="Subir una ilustración mía" onArchivo={(a) => accion(() => api.subirIlustracion(postId, a), "Ilustración subida y carcasa montada.")} />
                <span className="text-sm text-stone-500">Sirve si prefieres no usar Gemini para este post.</span>
              </div>
            )}
            {postId ? <Historial idPost={postId} generaciones={gens.datos ?? []} version={version} onCambio={() => accion(async () => {})} onError={setErrorGen} /> : <p className="text-stone-500">Guarda el post para empezar a generar.</p>}
          </Panel>

          <Panel>
            <details>
              <summary className="cursor-pointer text-lg font-semibold">Lo que se le pide a Gemini</summary>
              {sucio && <Aviso tono="aviso" className="mt-3">Hay cambios sin guardar; guarda para ver el texto actualizado.</Aviso>}
              {!postId && <p className="mt-3 text-stone-500">Guarda el post para ver el texto completo.</p>}
              {prompt.datos && (
                <div className="mt-3 space-y-4">
                  <div>
                    <h3 className="mb-2 font-semibold">Imágenes de referencia que se adjuntan</h3>
                    {prompt.datos.referencias.length === 0 ? (
                      <p className="text-stone-500">Ninguna.</p>
                    ) : (
                      <ul className="flex flex-wrap gap-3">
                        {prompt.datos.referencias.map((r) => (
                          <li key={r.ruta} className="w-24 text-center text-xs">
                            {r.existe ? <img src={r.url} alt="" className="aspect-square w-24 rounded-lg object-cover" /> : <div className="flex aspect-square w-24 items-center justify-center rounded-lg bg-red-100 font-semibold text-red-800">Falta</div>}
                            <span className="mt-1 block break-all">{r.ruta}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-stone-100 p-3 text-sm">{prompt.datos.prompt}</pre>
                </div>
              )}
            </details>
          </Panel>
        </div>
      </div>
    </div>
  );
}
