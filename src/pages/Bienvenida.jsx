import { KeyRound } from "lucide-react";
import { useState } from "react";
import { api } from "../api.js";
import { useApp } from "../contexto.js";
import { Aviso, Boton, Campo, Entrada, Panel } from "../components/ui.jsx";
import { FormNuevoProyecto } from "../components/FormProyecto.jsx";

export default function Bienvenida({ onProyectoCreado }) {
  const { estado, estilos, refrescarEstado } = useApp();
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  async function guardarClave(e) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      await api.guardarAjustes({ clave_gemini: clave });
      setClave("");
      await refrescarEstado();
    } catch (err) {
      setError(err.message);
    }
    setGuardando(false);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-bold">¡Bienvenida a InstaMaker!</h1>
      <p className="text-lg text-stone-600">Aquí creas posts de Instagram con ilustraciones, sin escribir código. Son dos pasos.</p>

      <Panel>
        <h2 className="mb-1 text-xl font-semibold">Paso 1: la clave de Gemini</h2>
        <p className="mb-4 text-stone-600">Es la “llave” que permite dibujar las imágenes. Se guarda solo en este computador.</p>
        {estado?.tieneClave ? (
          <Aviso tono="ok">Clave guardada ({estado.claveEnmascarada}). Puedes cambiarla después en Ajustes.</Aviso>
        ) : (
          <form onSubmit={guardarClave} className="space-y-3">
            <Campo etiqueta="Clave de Gemini">
              <Entrada type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" />
            </Campo>
            <Aviso tono="error">{error}</Aviso>
            <Boton icono={KeyRound} type="submit" variante="primario" disabled={!clave.trim() || guardando}>Guardar clave</Boton>
          </form>
        )}
      </Panel>

      <Panel>
        <h2 className="mb-4 text-xl font-semibold">Paso 2: crea tu primer proyecto</h2>
        <FormNuevoProyecto estilos={estilos} onCreado={onProyectoCreado} />
      </Panel>
    </div>
  );
}
