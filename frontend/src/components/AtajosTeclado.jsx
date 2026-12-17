import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { alternarTema } from "../theme/theme.js";
import Icono from "./Icono.jsx";

// Módulos navegables (Alt+número salta directo). Ctrl+K abre la paleta con búsqueda.
export const MODULOS = [
  { ruta: "/app/ventas", titulo: "Ventas diarias", tecla: "1" },
  { ruta: "/app/fianzas", titulo: "Venta a crédito", tecla: "2" },
  { ruta: "/app/clientes", titulo: "Clientes", tecla: "3" },
  { ruta: "/app/inventario", titulo: "Inventario", tecla: "4" },
  { ruta: "/app/produccion/despieces", titulo: "Optimizador de corte", tecla: "5" },
  { ruta: "/app/reportes", titulo: "Reportes", tecla: "6" },
  { ruta: "/app/bodegas", titulo: "Bodegas", tecla: "7" },
  { ruta: "/app/traslados", titulo: "Traslados", tecla: "8" },
  { ruta: "/app/facturas-canceladas", titulo: "Facturas canceladas", tecla: "9" },
  { ruta: "/app/lotes", titulo: "Lotes" },
  { ruta: "/app/inversiones", titulo: "Inversiones" },
  { ruta: "/app/historial-ventas", titulo: "Ventas del día a día" },
  { ruta: "/app/catalogo-admin", titulo: "Catálogo de muebles" },
];

const GENERALES = [
  ["Ctrl + K", "Buscar módulo o acción"],
  ["Alt + 1…9", "Ir al módulo"],
  ["/", "Ir al buscador de la pantalla"],
  ["Alt + T", "Cambiar tema claro / oscuro"],
  ["Ctrl + B", "Contraer / expandir el menú lateral"],
  ["?", "Mostrar esta ayuda"],
  ["Esc", "Cerrar ventana"],
  ["Ctrl + Enter", "Enviar formulario / acción principal"],
  ["Ctrl + S", "Guardar (si la pantalla lo permite)"],
  ["↑ ↓ ← →", "Moverse entre celdas de una tabla"],
  ["Enter / Shift+Enter", "Bajar / subir una fila en una tabla"],
];

const ESCRIBIENDO = (el) => el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable);

function moverEnTabla(e) {
  const celda = e.target.closest("td, th");
  const tabla = e.target.closest("table");
  if (!celda || !tabla || !["INPUT", "SELECT"].includes(e.target.tagName)) return false;
  const fila = celda.parentElement;
  const col = [...fila.children].indexOf(celda);
  const filas = [...tabla.querySelectorAll("tr")].filter((f) => f.querySelector("input, select"));
  const i = filas.indexOf(fila);
  let destino = null;
  if (e.key === "ArrowDown" || (e.key === "Enter" && !e.shiftKey)) destino = filas[i + 1]?.children[col];
  else if (e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey)) destino = filas[i - 1]?.children[col];
  else if (e.key === "ArrowRight" && (e.target.type === "checkbox" || e.target.selectionStart === e.target.value?.length)) destino = celda.nextElementSibling;
  else if (e.key === "ArrowLeft" && (e.target.type === "checkbox" || e.target.selectionEnd === 0)) destino = celda.previousElementSibling;
  const campo = destino?.querySelector("input, select, textarea, button");
  if (!campo) return false;
  e.preventDefault();
  campo.focus();
  campo.select?.();
  return true;
}

export default function AtajosTeclado() {
  const navigate = useNavigate();
  const [paleta, setPaleta] = useState(false);
  const [ayuda, setAyuda] = useState(false);
  const [consulta, setConsulta] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);

  const acciones = useMemo(() => [
    ...MODULOS.map((m) => ({ titulo: m.titulo, pista: m.tecla ? `Alt+${m.tecla}` : "Ir a", ejecutar: () => navigate(m.ruta) })),
    { titulo: "Cambiar tema claro / oscuro", pista: "Alt+T", ejecutar: () => alternarTema() },
    { titulo: "Ver atajos de teclado", pista: "?", ejecutar: () => setAyuda(true) },
  ], [navigate]);

  const filtradas = useMemo(() => {
    const q = consulta.trim().toLowerCase();
    return q ? acciones.filter((a) => a.titulo.toLowerCase().includes(q)) : acciones;
  }, [acciones, consulta]);

  const cerrar = useCallback(() => { setPaleta(false); setAyuda(false); setConsulta(""); setSel(0); }, []);

  useEffect(() => {
    const alTeclear = (e) => {
      const escribiendo = ESCRIBIENDO(e.target);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setAyuda(false); setPaleta((v) => !v); setConsulta(""); setSel(0); return; }
      if (e.altKey && e.key.toLowerCase() === "t") { e.preventDefault(); alternarTema(); return; }
      if (e.altKey && /^[1-9]$/.test(e.key)) {
        const m = MODULOS.find((x) => x.tecla === e.key);
        if (m) { e.preventDefault(); navigate(m.ruta); }
        return;
      }
      if (e.key === "Escape" && (paleta || ayuda)) { e.preventDefault(); cerrar(); return; }
      if (paleta || ayuda) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        const form = e.target.closest?.("form");
        if (form) { e.preventDefault(); form.requestSubmit(); return; }
        const principal = document.querySelector('[data-atajo="principal"]');
        if (principal) { e.preventDefault(); principal.click(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        document.querySelector('[data-atajo="guardar"]')?.click();
        return;
      }
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter"].includes(e.key) && !e.ctrlKey && !e.altKey && moverEnTabla(e)) return;
      if (!escribiendo && e.key === "/") {
        const buscador = document.querySelector('[data-atajo="buscar"], input[type="search"], input[placeholder*="uscar" i]');
        if (buscador) { e.preventDefault(); buscador.focus(); buscador.select?.(); }
        return;
      }
      if (!escribiendo && (e.key === "?" || e.key === "F1")) { e.preventDefault(); setAyuda(true); }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [navigate, paleta, ayuda, cerrar]);

  useEffect(() => { if (paleta) setTimeout(() => inputRef.current?.focus(), 0); }, [paleta]);

  const alTeclearPaleta = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(filtradas.length - 1, s + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); const a = filtradas[sel]; if (a) { cerrar(); a.ejecutar(); } }
  };

  return (
    <>
      <button type="button" className="kbd-trigger" onClick={() => { setPaleta(true); setConsulta(""); }} title="Buscar módulo o acción (Ctrl+K)">
        <Icono nombre="buscar" /><span className="kbd-trigger-text">Buscar</span>
        <span className="kbd">Ctrl</span><span className="kbd">K</span>
      </button>
      {paleta && (
        <div className="palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
          <div className="palette" role="dialog" aria-modal="true" aria-label="Buscar módulo o acción">
            <input ref={inputRef} value={consulta} onChange={(e) => { setConsulta(e.target.value); setSel(0); }} onKeyDown={alTeclearPaleta}
                   placeholder="Escribe un módulo o acción…" aria-label="Buscar" />
            <ul role="listbox">
              {filtradas.map((a, i) => (
                <li key={a.titulo} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => { cerrar(); a.ejecutar(); }}>
                  <span>{a.titulo}</span><small>{a.pista}</small>
                </li>
              ))}
              {!filtradas.length && <li aria-selected="false"><span>Sin resultados</span></li>}
            </ul>
            <div className="palette-foot"><span><span className="kbd">↑</span> <span className="kbd">↓</span> moverse</span><span><span className="kbd">Enter</span> abrir</span><span><span className="kbd">Esc</span> cerrar</span></div>
          </div>
        </div>
      )}
      {ayuda && (
        <div className="palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
          <div className="palette" role="dialog" aria-modal="true" aria-label="Atajos de teclado">
            <div style={{ padding: "1rem 1.2rem .2rem" }}><strong>Atajos de teclado</strong></div>
            <div className="shortcuts-grid">
              {GENERALES.map(([k, d]) => (<div key={k}><span>{d}</span><span className="kbd">{k}</span></div>))}
            </div>
            <div className="palette-foot"><span><span className="kbd">Esc</span> cerrar</span></div>
          </div>
        </div>
      )}
    </>
  );
}
