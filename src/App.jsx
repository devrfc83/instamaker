import { useCallback, useEffect, useMemo, useState } from "react";
import { FolderKanban, Images, LayoutGrid, Plus, Settings, Sparkles, SlidersHorizontal } from "lucide-react";
import { api } from "./api.js";
import { ContextoApp } from "./contexto.js";
import { ir, useHash } from "./hooks.js";
import { Aviso, Cargando, Panel, Titulo } from "./components/ui.jsx";
import { FormNuevoProyecto } from "./components/FormProyecto.jsx";
import Bienvenida from "./pages/Bienvenida.jsx";
import Posts from "./pages/Posts.jsx";
import EditorPost from "./pages/EditorPost.jsx";
import Biblioteca from "./pages/Biblioteca.jsx";
import ConfigProyecto from "./pages/ConfigProyecto.jsx";
import Ajustes from "./pages/Ajustes.jsx";

const NAV = [
  ["posts", "Posts", LayoutGrid],
  ["biblioteca", "Biblioteca", Images],
  ["proyecto", "Estilo", SlidersHorizontal],
  ["ajustes", "Ajustes", Settings],
];

export default function App() {
  const partes = useHash();
  const [proyectos, setProyectos] = useState(null);
  const [estilos, setEstilos] = useState([]);
  const [estado, setEstado] = useState(null);
  const [error, setError] = useState("");
  const [proyectoId, setProyectoId] = useState(() => Number(localStorage.getItem("proyectoId")) || null);

  const refrescarEstado = useCallback(() => api.estado().then(setEstado).catch(() => {}), []);
  const refrescarProyectos = useCallback(async () => {
    const [p, e] = await Promise.all([api.proyectos(), api.estilos()]);
    setProyectos(p);
    setEstilos(e);
    return p;
  }, []);

  useEffect(() => {
    refrescarProyectos().catch((e) => setError(e.message));
    refrescarEstado();
  }, [refrescarProyectos, refrescarEstado]);

  const proyecto = useMemo(() => proyectos?.find((p) => p.id === proyectoId) ?? proyectos?.[0] ?? null, [proyectos, proyectoId]);

  const elegirProyecto = (id) => {
    localStorage.setItem("proyectoId", String(id));
    setProyectoId(id);
    ir("posts");
  };

  const ctx = useMemo(
    () => ({ proyecto, proyectos, estilos, estado, refrescarEstado, refrescarProyectos, elegirProyecto }),
    [proyecto, proyectos, estilos, estado, refrescarEstado, refrescarProyectos],
  );

  if (error) return <div className="mx-auto max-w-xl p-8"><Aviso tono="error">{error}</Aviso></div>;
  if (!proyectos) return <Cargando />;

  const [seccion = "posts", param] = partes;
  const sinProyecto = !proyecto;

  let pagina;
  if (seccion === "ajustes") pagina = <Ajustes />;
  else if (seccion === "nuevo-proyecto")
    pagina = (
      <Panel className="mx-auto max-w-xl">
        <Titulo>Nuevo proyecto</Titulo>
        <FormNuevoProyecto
          estilos={estilos}
          onCreado={async (p) => {
            await refrescarProyectos();
            elegirProyecto(p.id);
          }}
          onCancelar={() => ir("posts")}
        />
      </Panel>
    );
  else if (sinProyecto) pagina = <Bienvenida onProyectoCreado={async (p) => { await refrescarProyectos(); elegirProyecto(p.id); }} />;
  else if (seccion === "biblioteca") pagina = <Biblioteca key={proyecto.id} />;
  else if (seccion === "proyecto") pagina = <ConfigProyecto key={proyecto.id} />;
  else if (seccion === "posts" && param) pagina = <EditorPost key={`${proyecto.id}-${param}`} idPost={param} />;
  else pagina = <Posts key={proyecto.id} />;

  return (
    <ContextoApp.Provider value={ctx}>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:bg-white focus:p-2">Saltar al contenido</a>
      <div className="min-h-screen md:pl-24">
        <nav
          aria-label="Principal"
          className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-stone-200 bg-white px-2 py-1 md:inset-y-0 md:right-auto md:w-24 md:flex-col md:items-center md:justify-start md:gap-2 md:border-r md:border-t-0 md:px-0 md:py-4"
        >
          <a href="#/posts" aria-label="InstaMaker, inicio" className="degradado-ig mb-3 hidden h-12 w-12 items-center justify-center rounded-2xl text-white md:flex">
            <Sparkles size={24} aria-hidden="true" />
          </a>
          {NAV.map(([clave, texto, Icono]) => {
            const activo = seccion === clave;
            return (
              <a
                key={clave}
                href={`#/${clave}`}
                aria-current={activo ? "page" : undefined}
                className={`flex min-h-14 w-20 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold transition-colors ${activo ? "bg-teal-50 text-teal-700" : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"}`}
              >
                <span className={`flex h-8 w-12 items-center justify-center rounded-full ${activo ? "bg-sol text-stone-900" : ""}`}>
                  <Icono size={20} strokeWidth={2.2} aria-hidden="true" />
                </span>
                {texto}
              </a>
            );
          })}
        </nav>

        <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 md:px-8">
            <a href="#/posts" className="font-display text-xl font-extrabold tracking-tight md:hidden">InstaMaker</a>
            {proyectos.length > 0 && (
              <label className="flex items-center gap-2">
                <FolderKanban size={18} className="text-stone-500" aria-hidden="true" />
                <select
                  aria-label="Proyecto"
                  className="min-h-10 rounded-full border border-stone-300 bg-white px-4 font-semibold hover:border-stone-400"
                  value={proyecto?.id ?? ""}
                  onChange={(e) => (e.target.value === "nuevo" ? ir("nuevo-proyecto") : elegirProyecto(Number(e.target.value)))}
                >
                  {proyectos.map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre}</option>
                  ))}
                  <option value="nuevo">+ Nuevo proyecto…</option>
                </select>
              </label>
            )}
            <a href="#/nuevo-proyecto" className="hidden items-center gap-1 rounded-full px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100 sm:inline-flex">
              <Plus size={16} aria-hidden="true" /> Proyecto
            </a>
            {estado && (
              <span className="ml-auto inline-flex items-center gap-2 rounded-full bg-stone-100 px-3 py-1.5 text-sm font-medium text-stone-600" aria-live="polite">
                <Sparkles size={15} className="text-teal-600" aria-hidden="true" />
                Este mes: {estado.usoMes} {estado.tope > 0 ? `de ${estado.tope} ` : ""}ilustraciones
              </span>
            )}
          </div>
          {estado && !estado.tieneClave && seccion !== "ajustes" && (
            <div className="bg-sol px-4 py-2 text-center font-medium text-stone-900">
              Falta la clave de Gemini para generar imágenes. <a className="font-bold underline" href="#/ajustes">Agrégala en Ajustes</a>.
            </div>
          )}
        </header>
        <main id="contenido" className="lienzo mx-auto min-h-[calc(100vh-3.5rem)] px-4 pb-28 pt-8 md:px-8 md:pb-12">
          <div className="mx-auto max-w-6xl">{pagina}</div>
        </main>
      </div>
    </ContextoApp.Provider>
  );
}
