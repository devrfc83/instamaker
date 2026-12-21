import { Download, Lock, LockOpen, Save, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../contexto.js";
import { Aviso, Boton, Campo, Entrada, Panel, SubirArchivo, Titulo } from "../components/ui.jsx";

export default function Ajustes() {
  const { estado, proyecto, refrescarEstado, refrescarProyectos, elegirProyecto } = useApp();
  const [clave, setClave] = useState("");
  // La clave guardada va bloqueada: el campo no existe hasta desbloquearlo, así el gestor de contraseñas no lo rellena.
  const [editandoClave, setEditandoClave] = useState(false);
  const [modelo, setModelo] = useState("");
  const [tope, setTope] = useState("");
  const [msg, setMsg] = useState({ tono: "", texto: "" });
  const [guardando, setGuardando] = useState(false);
  const [msgProyectos, setMsgProyectos] = useState({ tono: "", texto: "" });
  const [importando, setImportando] = useState(false);

  useEffect(() => {
    if (estado) {
      setModelo(estado.modelo);
      setTope(String(estado.tope));
    }
  }, [estado?.modelo, estado?.tope]); // eslint-disable-line react-hooks/exhaustive-deps

  const bloqueada = Boolean(estado?.tieneClave) && !editandoClave;

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    setMsg({ tono: "", texto: "" });
    try {
      const datos = { modelo, tope_mensual: Number(tope) };
      if (clave.trim()) datos.clave_gemini = clave;
      await api.guardarAjustes(datos);
      setClave("");
      setEditandoClave(false);
      await refrescarEstado();
      setMsg({ tono: "ok", texto: "Ajustes guardados." });
    } catch (err) {
      setMsg({ tono: "error", texto: err.message });
    }
    setGuardando(false);
  }

  function cancelarCambioClave() {
    setClave("");
    setEditandoClave(false);
  }

  async function importar(archivo) {
    setImportando(true);
    setMsgProyectos({ tono: "", texto: "" });
    try {
      const nuevo = await api.importarProyecto(archivo);
      await refrescarProyectos();
      elegirProyecto(nuevo.id);
    } catch (err) {
      setMsgProyectos({ tono: "error", texto: err.message });
      setImportando(false);
    }
  }

  if (!estado) return null;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Titulo>Ajustes</Titulo>
      <form onSubmit={guardar} className="space-y-5">
        <Panel className="space-y-4">
          <h2 className="text-lg font-semibold">Gemini</h2>
          <div className="space-y-1">
            <span className="block text-sm font-semibold text-stone-700">Clave de Gemini</span>
            {bloqueada ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="flex min-h-11 items-center gap-2 font-mono text-stone-700">
                  <Lock size={18} aria-hidden="true" />
                  <span>{estado.claveEnmascarada}</span>
                  <span className="sr-only">(clave guardada, bloqueada)</span>
                </p>
                <Boton icono={LockOpen} onClick={() => setEditandoClave(true)}>Desbloquear para cambiar</Boton>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Entrada
                  type="password"
                  aria-label="Clave de Gemini nueva"
                  className="max-w-md flex-1"
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  autoComplete="off"
                  data-bwignore="true"
                  placeholder="Pega aquí la clave nueva"
                />
                {estado.tieneClave && <Boton onClick={cancelarCambioClave}>Cancelar</Boton>}
              </div>
            )}
            <span className="block text-sm text-stone-500">
              {estado.tieneClave ? "Solo se cambia si desbloqueas el campo y escribes una clave nueva." : "Todavía no hay una clave guardada."}
            </span>
          </div>
          <Campo etiqueta="Modelo de imágenes" ayuda="Normalmente no hace falta cambiarlo.">
            <Entrada value={modelo} onChange={(e) => setModelo(e.target.value)} />
          </Campo>
        </Panel>

        <Panel className="space-y-4">
          <h2 className="text-lg font-semibold">Control de gasto</h2>
          <Campo etiqueta="Tope mensual de ilustraciones" ayuda="Cuando se alcanza, InstaMaker deja de pedir imágenes hasta el mes siguiente. Escribe 0 para no poner tope.">
            <Entrada type="number" min="0" step="1" value={tope} onChange={(e) => setTope(e.target.value)} />
          </Campo>
          <p>
            Este mes se han generado <strong>{estado.usoMes}</strong> ilustraciones.
          </p>
        </Panel>

        <Panel>
          <h2 className="mb-2 text-lg font-semibold">Respaldo</h2>
          <p className="text-stone-600">Todo lo que creas (proyectos, personajes, posts e imágenes) vive en esta carpeta. Para hacer un respaldo, copia la carpeta completa:</p>
          <p className="mt-2 break-all rounded bg-stone-100 p-2 font-mono text-sm">{estado.carpetaDatos}</p>
        </Panel>

        <Aviso tono={msg.tono || "info"}>{msg.texto}</Aviso>
        <Boton icono={Save} type="submit" variante="primario" disabled={guardando}>{guardando ? "Guardando…" : "Guardar ajustes"}</Boton>
      </form>

      <Panel className="space-y-4">
        <h2 className="text-lg font-semibold">Proyectos</h2>
        <p className="text-stone-600">
          Exporta un proyecto completo (personajes, escenarios, artefactos, posts, imágenes y carcasa) en un archivo .zip para pasárselo a otra persona.
          La clave de Gemini no se incluye.
        </p>
        <div className="flex flex-wrap gap-3">
          {proyecto && (
            <a
              href={api.urlExportar(proyecto.id)}
              download
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-stone-300 bg-white px-5 py-2 font-semibold transition-colors hover:border-teal-300 hover:bg-teal-50 focus-visible:outline-3 focus-visible:outline-sol"
            >
              <Download size={18} strokeWidth={2.2} aria-hidden="true" />
              Exportar «{proyecto.nombre}»
            </a>
          )}
          <SubirArchivo
            texto={importando ? "Importando…" : "Importar proyecto (.zip)"}
            icono={Upload}
            aceptar=".zip,application/zip"
            disabled={importando}
            onArchivo={importar}
          />
        </div>
        {msgProyectos.texto && <Aviso tono={msgProyectos.tono}>{msgProyectos.texto}</Aviso>}
      </Panel>
    </div>
  );
}
