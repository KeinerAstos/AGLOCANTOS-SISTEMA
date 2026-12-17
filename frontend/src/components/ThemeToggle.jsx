import { useEffect, useState } from "react";
import { alternarTema, temaInicial } from "../theme/theme.js";
import Icono from "./Icono.jsx";

export default function ThemeToggle() {
  const [tema, setTema] = useState(() => document.documentElement.getAttribute("data-theme") || temaInicial());
  useEffect(() => {
    const alCambiar = (e) => setTema(e.detail);
    window.addEventListener("trazo-tema", alCambiar);
    return () => window.removeEventListener("trazo-tema", alCambiar);
  }, []);
  return (
    <button type="button" className="theme-toggle" onClick={() => setTema(alternarTema())}
            title="Cambiar tema (Alt+T)" aria-label={`Tema ${tema === "light" ? "claro" : "oscuro"}. Cambiar`}>
      <span className="theme-toggle-icon" aria-hidden="true"><Icono nombre={tema === "light" ? "sol" : "luna"} /></span>
      <span>{tema === "light" ? "Claro" : "Oscuro"}</span>
    </button>
  );
}
