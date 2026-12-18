import { useEffect, useState } from "react";

// Controles del plano de una lámina (components/PlanoLamina.jsx).
// Atajos (cuando no se escribe en un campo): C cortes · R retales · + / - / 0 zoom.
// Va en su propio archivo para que PlanoLamina.jsx solo exporte componentes (recarga rápida de Vite).
export function useControlesPlano() {
  const [verCortes, setVerCortes] = useState(false);   // de entrada el plano se ve como SketchCut; C muestra la secuencia
  const [verRetales, setVerRetales] = useState(true);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const alTeclear = (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName) || e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === "c") setVerCortes((v) => !v);
      else if (k === "r") setVerRetales((v) => !v);
      else if (k === "+" || k === "=") setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)));
      else if (k === "-") setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)));
      else if (k === "0") setZoom(1);
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, []);
  return { verCortes, setVerCortes, verRetales, setVerRetales, zoom, setZoom };
}
