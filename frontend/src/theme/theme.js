// Tema claro / oscuro. Se guarda en localStorage y respeta la preferencia del sistema la primera vez.
const CLAVE = "trazo_tema";

export function temaInicial() {
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (guardado === "light" || guardado === "dark") return guardado;
  } catch { /* sin almacenamiento */ }
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function aplicarTema(tema) {
  document.documentElement.setAttribute("data-theme", tema);
  try { localStorage.setItem(CLAVE, tema); } catch { /* ignorar */ }
  window.dispatchEvent(new CustomEvent("trazo-tema", { detail: tema }));
}

export function alternarTema() {
  const actual = document.documentElement.getAttribute("data-theme") || temaInicial();
  const nuevo = actual === "light" ? "dark" : "light";
  aplicarTema(nuevo);
  return nuevo;
}
