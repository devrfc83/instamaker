import { Miniatura } from "./ui.jsx";
import { etiquetaRecurso } from "../nombres.js";

export function SelectorRecursos({ recursos, seleccion, onCambiar, multiple = true, vacio }) {
  if (!recursos.length) return <p className="text-stone-500">{vacio}</p>;
  const alternar = (id) => {
    if (multiple) onCambiar(seleccion.includes(id) ? seleccion.filter((x) => x !== id) : [...seleccion, id]);
    else onCambiar(seleccion.includes(id) ? [] : [id]);
  };
  return (
    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
      {recursos.map((r) => {
        const activo = seleccion.includes(r.id);
        return (
          <li key={r.id}>
            <button
              type="button"
              aria-pressed={activo}
              title={etiquetaRecurso(r)}
              onClick={() => alternar(r.id)}
              className={`w-full overflow-hidden rounded-lg border-2 text-left ${activo ? "border-teal-600 ring-2 ring-teal-300" : "border-stone-200 hover:border-stone-400"}`}
            >
              <Miniatura url={r.url} alt="" className="aspect-square w-full" />
              <span className={`block truncate px-2 py-1 text-sm ${activo ? "bg-teal-600 font-semibold text-white" : "bg-white"}`}>
                {activo ? "✓ " : ""}
                {etiquetaRecurso(r)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
