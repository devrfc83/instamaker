import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";

const VARIANTES = {
  primario: "boton-primario text-white shadow-sm disabled:bg-none disabled:bg-stone-300 disabled:text-stone-500",
  secundario: "bg-white text-stone-800 border border-stone-300 hover:border-teal-300 hover:bg-teal-50 disabled:text-stone-400 disabled:hover:bg-white disabled:hover:border-stone-300",
  peligro: "bg-white text-red-700 border border-red-300 hover:bg-red-50 disabled:text-stone-400",
};

export function Boton({ variante = "secundario", className = "", type = "button", icono: Icono, children, ...props }) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2 font-semibold transition-colors disabled:cursor-not-allowed ${VARIANTES[variante]} ${className}`}
      {...props}
    >
      {Icono && <Icono size={18} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />}
      {children}
    </button>
  );
}

export function Campo({ etiqueta, ayuda, children, className = "" }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-semibold text-stone-700">{etiqueta}</span>
      {children}
      {ayuda && <span className="mt-1 block text-sm text-stone-500">{ayuda}</span>}
    </label>
  );
}

const ENTRADA = "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 min-h-11 transition-colors hover:border-stone-400 focus:border-teal-600";
export const Entrada = (props) => <input className={ENTRADA} {...props} />;
export const AreaTexto = ({ filas = 3, ...props }) => <textarea rows={filas} className={ENTRADA} {...props} />;
export const Seleccion = (props) => <select className={ENTRADA} {...props} />;

const TONOS = {
  error: ["border-red-300 bg-red-50 text-red-800", XCircle],
  info: ["border-teal-300 bg-teal-50 text-stone-800", Info],
  aviso: ["border-amber-300 bg-amber-50 text-amber-900", AlertTriangle],
  ok: ["border-emerald-300 bg-emerald-50 text-emerald-900", CheckCircle2],
};

export function Aviso({ tono = "info", children, className = "" }) {
  if (!children) return null;
  const [clases, Icono] = TONOS[tono];
  return (
    <div role={tono === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${clases} ${className}`}>
      <Icono size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const ESTADOS = {
  borrador: ["Borrador", "bg-stone-100 text-stone-600 ring-1 ring-stone-300"],
  generando: ["Generando…", "bg-sol/30 text-amber-900 animate-pulse"],
  ilustrado: ["Ilustrado", "bg-teal-100 text-teal-800"],
  listo: ["Listo", "bg-emerald-100 text-emerald-800"],
  error: ["Con error", "bg-red-100 text-red-800"],
};

export function Insignia({ estado }) {
  const [texto, clases] = ESTADOS[estado] ?? [estado, "bg-stone-200"];
  return <span className={`inline-block rounded-full px-3 py-0.5 text-sm font-medium ${clases}`}>{texto}</span>;
}

export const Cargando = ({ texto = "Cargando…" }) => (
  <p role="status" className="py-8 text-center text-stone-500">{texto}</p>
);

export const Titulo = ({ children, acciones }) => (
  <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
    <h1 className="text-3xl font-extrabold">{children}</h1>
    <div className="flex flex-wrap gap-2">{acciones}</div>
  </div>
);

export function Pestanas({ opciones, valor, onCambiar }) {
  return (
    <div role="tablist" className="mb-6 flex flex-wrap gap-2">
      {opciones.map(([clave, texto]) => (
        <button
          key={clave}
          role="tab"
          aria-selected={valor === clave}
          onClick={() => onCambiar(clave)}
          className={`min-h-11 rounded-full px-5 py-2 font-semibold transition-colors ${valor === clave ? "bg-stone-900 text-white" : "border border-stone-300 bg-white hover:border-teal-300 hover:bg-teal-50"}`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}

export const Panel = ({ children, className = "" }) => (
  <section className={`rounded-2xl border border-stone-200 bg-white p-5 ${className}`}>{children}</section>
);

export function SubirArchivo({ texto, onArchivo, disabled, variante = "secundario", icono: Icono, aceptar = "image/*" }) {
  return (
    <label className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-5 py-2 font-semibold transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-sol ${variante === "primario" ? "boton-primario text-white" : "border border-stone-300 bg-white hover:border-teal-300 hover:bg-teal-50"} ${disabled ? "pointer-events-none opacity-50" : ""}`}>
      {Icono && <Icono size={18} strokeWidth={2.2} aria-hidden="true" />}
      {texto}
      <input
        type="file"
        accept={aceptar}
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          const a = e.target.files?.[0];
          e.target.value = "";
          if (a) onArchivo(a);
        }}
      />
    </label>
  );
}

export function Miniatura({ url, alt, className = "" }) {
  return url ? (
    <img src={url} alt={alt} loading="lazy" className={`bg-stone-100 object-cover ${className}`} />
  ) : (
    <div role="img" aria-label="Sin imagen" className={`flex items-center justify-center bg-stone-100 text-sm text-stone-400 ${className}`}>
      Sin imagen
    </div>
  );
}
