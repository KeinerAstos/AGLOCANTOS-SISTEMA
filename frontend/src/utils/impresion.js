import { apiFetch } from "../api/client.js";
import { abrirPdfAutenticado } from "./abrirPdfAutenticado.js";
import "../styles/impresion.css";

// Imprimir un documento del sistema.
//  · Si la impresión en red está activa (Configuración → Datos de la empresa) y hay una estación de impresión,
//    el documento se manda a esa impresora (la imprime el equipo que tiene la impresora conectada).
//  · Si no, se abre el PDF en este dispositivo para imprimirlo aquí.
// Devuelve { enRed: true, estacion } o { enRed: false }.

let cache = { t: 0, estado: null };

export async function estadoImpresion({ fresco = false } = {}) {
  if (!fresco && cache.estado && Date.now() - cache.t < 10000) return cache.estado;
  try {
    const r = await apiFetch("/impresion/estado");
    const d = await r.json();
    cache = { t: Date.now(), estado: r.ok ? d : null };
  } catch {
    cache = { t: Date.now(), estado: null };
  }
  return cache.estado;
}

export function avisoImpresion(texto, tipo = "ok") {
  const el = document.createElement("div");
  el.className = `impresion-aviso ${tipo}`;
  el.setAttribute("role", "status");
  el.textContent = texto;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add("sale"), 3800);
  setTimeout(() => el.remove(), 4300);
}

export async function imprimirDocumento({ ruta, titulo = "Documento", tipo = "", copias = 1 }) {
  // si ya se sabe que no hay impresión en red, el PDF se abre de inmediato (dentro del clic: el navegador no lo bloquea)
  const conocido = cache.estado && Date.now() - cache.t < 60000 ? cache.estado : null;
  if (conocido && !(conocido.habilitada && conocido.estaciones?.length)) {
    await abrirPdfAutenticado({ ruta, titulo: `Preparando ${titulo.toLowerCase()}` });
    return { enRed: false };
  }
  const estado = conocido || await estadoImpresion();
  if (estado?.habilitada && estado.estaciones?.length) {
    const r = await apiFetch("/impresion/trabajos", { method: "POST", body: JSON.stringify({ ruta, titulo, tipo, copias }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.ok) {
      avisoImpresion(d.estacion?.en_linea
        ? `🖨 Enviado a "${d.estacion.nombre}". Sale en unos segundos.`
        : `🖨 En cola para "${d.estacion?.nombre}". Se imprimirá cuando esa estación se conecte.`, d.estacion?.en_linea ? "ok" : "aviso");
      return { enRed: true, estacion: d.estacion };
    }
    avisoImpresion(d.message || "No se pudo enviar a la impresora; se abre el PDF aquí.", "aviso");
  }
  await abrirPdfAutenticado({ ruta, titulo: `Preparando ${titulo.toLowerCase()}` });
  return { enRed: false };
}
