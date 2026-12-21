import { Plus } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../contexto.js";
import { ir, useCargar, useSondeo } from "../hooks.js";
import { Aviso, Boton, Cargando, Insignia, Miniatura, Panel, Titulo } from "../components/ui.jsx";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (ym) => {
  const [a, m] = ym.split("-");
  return `${MESES[Number(m) - 1]} de ${a}`;
};
const diaDe = (f) => `${Number(f.slice(8, 10))} de ${MESES[Number(f.slice(5, 7)) - 1]}`;

export default function Posts() {
  const { proyecto } = useApp();
  const { datos, error, cargando, recargar } = useCargar(() => api.posts(proyecto.id), [proyecto.id]);
  useSondeo(datos?.some((p) => p.estado === "generando"), () => recargar(true));

  if (cargando && !datos) return <Cargando />;
  const grupos = {};
  for (const p of datos ?? []) (grupos[p.fecha.slice(0, 7)] ??= []).push(p);
  const meses = Object.keys(grupos).sort().reverse();

  return (
    <div>
      <Titulo acciones={<Boton icono={Plus} variante="primario" onClick={() => ir("posts/nuevo")}>Nuevo post</Boton>}>Posts de {proyecto.nombre}</Titulo>
      <Aviso tono="error">{error}</Aviso>
      {datos?.length === 0 && (
        <Panel className="py-10 text-center">
          <p className="mb-4 text-lg text-stone-600">Todavía no hay posts en este proyecto.</p>
          <Boton icono={Plus} variante="primario" onClick={() => ir("posts/nuevo")}>Crear el primero</Boton>
        </Panel>
      )}
      {meses.map((m) => (
        <section key={m} className="mb-8">
          <h2 className="mb-3 text-lg font-semibold first-letter:uppercase text-stone-600">{nombreMes(m)}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {grupos[m].map((p) => (
              <li key={p.id}>
                <a href={`#/posts/${p.id}`} className="flex gap-4 rounded-xl border border-stone-200 bg-white p-3 shadow-sm hover:border-teal-500">
                  <Miniatura url={p.miniatura} alt="" className="h-24 w-24 shrink-0 rounded-lg" />
                  <span className="min-w-0 space-y-1">
                    <span className="block text-sm text-stone-500">{diaDe(p.fecha)}</span>
                    <span className="block truncate font-semibold">{p.slug}</span>
                    <span className="line-clamp-2 block text-sm text-stone-600">{p.caption}</span>
                    <Insignia estado={p.estado} />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
