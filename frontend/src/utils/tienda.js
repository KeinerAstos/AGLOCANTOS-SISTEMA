// Utilidades de la tienda pública (catálogo y ficha de producto).

export function precioTienda(value) {
  if (value === null || value === undefined || value === "") return "Consultar precio";
  return Number(value).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
}

const n = (v) => Number(v).toLocaleString("es-CO", { maximumFractionDigits: 1 });

// "50 × 40 × 50,7 cm" (frente × fondo × alto)
export function medidasTexto(p) {
  if (!p?.ancho_cm || !p?.alto_cm) return "";
  return `${n(p.ancho_cm)} × ${n(p.profundidad_cm || 0)} × ${n(p.alto_cm)} cm`;
}

export function numeroCm(v) {
  return v ? `${n(v)} cm` : "—";
}

// catalogo_productos.modelo_3d llega como texto JSON
export function leerModelo3d(valor) {
  if (!valor) return null;
  if (typeof valor === "object") return Array.isArray(valor.piezas) && valor.piezas.length ? valor : null;
  try {
    const m = JSON.parse(valor);
    return Array.isArray(m?.piezas) && m.piezas.length ? m : null;
  } catch {
    return null;
  }
}

// muestras de color a partir del texto del acabado ("Roble y blanco" -> roble + blanco)
const MUESTRAS = { roble: "#c79f72", blanco: "#f1eee8", grafito: "#3d4146", negro: "#1c1c1e", gris: "#8b8f94" };
export function muestrasColor(texto = "") {
  const t = String(texto || "").toLowerCase();
  return Object.entries(MUESTRAS).filter(([k]) => t.includes(k)).map(([k, c]) => ({ nombre: k, color: c }));
}
