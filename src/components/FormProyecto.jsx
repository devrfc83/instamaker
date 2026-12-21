import { Plus, X } from "lucide-react";
import { useState } from "react";
import { api } from "../api.js";
import { Aviso, Boton, Campo, Entrada, Seleccion } from "./ui.jsx";

export function FormNuevoProyecto({ estilos, onCreado, onCancelar }) {
  const [nombre, setNombre] = useState("");
  const [estiloId, setEstiloId] = useState(estilos[0]?.id ?? "");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    setOcupado(true);
    setError("");
    try {
      onCreado(await api.crearProyecto({ nombre, estilo_id: Number(estiloId) }));
    } catch (err) {
      setError(err.message);
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <Campo etiqueta="Nombre del proyecto">
        <Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Mi proyecto" required autoFocus />
      </Campo>
      <Campo etiqueta="Estilo de dibujo" ayuda="Cómo se verán las ilustraciones. Lo puedes cambiar después.">
        <Seleccion value={estiloId} onChange={(e) => setEstiloId(e.target.value)}>
          {estilos.map((s) => (
            <option key={s.id} value={s.id}>{s.nombre}</option>
          ))}
        </Seleccion>
      </Campo>
      <Aviso tono="error">{error}</Aviso>
      <div className="flex gap-2">
        <Boton icono={Plus} type="submit" variante="primario" disabled={ocupado || !nombre.trim()}>{ocupado ? "Creando…" : "Crear proyecto"}</Boton>
        {onCancelar && <Boton icono={X} onClick={onCancelar}>Cancelar</Boton>}
      </div>
    </form>
  );
}
