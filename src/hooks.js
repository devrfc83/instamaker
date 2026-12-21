import { useCallback, useEffect, useRef, useState } from "react";

export function useCargar(fn, deps) {
  const [s, setS] = useState({ datos: null, error: null, cargando: true });
  const ref = useRef(fn);
  ref.current = fn;
  const recargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setS((x) => ({ ...x, cargando: true }));
    try {
      setS({ datos: await ref.current(), error: null, cargando: false });
    } catch (e) {
      setS((x) => ({ ...x, error: e.message, cargando: false }));
    }
  }, []);
  useEffect(() => {
    recargar();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...s, recargar };
}

export function useSondeo(activo, fn, ms = 1500) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!activo) return;
    const t = setInterval(() => ref.current(), ms);
    return () => clearInterval(t);
  }, [activo, ms]);
}

export function useHash() {
  const leer = () => window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [partes, setPartes] = useState(leer);
  useEffect(() => {
    const f = () => setPartes(leer());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return partes;
}

export const ir = (ruta) => {
  window.location.hash = `/${ruta}`;
};
