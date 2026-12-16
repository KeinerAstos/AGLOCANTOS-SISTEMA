# Trazo — del cuaderno al corte

Trazo es el nombre del desarrollo que une dos cosas dentro de STR / Aglocantos:

1. **Trazo Lector**: lee fotos de listas de cortes escritas a mano (cantidad, largo, ancho, cantos) y las pasa a piezas.
2. **Trazo Optimizador**: distribuye las piezas en láminas con un plan de cortes de escuadradora (guillotina), retales y PDF.

## Qué cambió en esta rama (`trazo`)

| Área | Cambio |
|---|---|
| Marca | Logo, nombre y favicon (`frontend/public/trazo-logo.svg`, `components/Logo.jsx`). |
| Tema | Claro y oscuro (botón arriba o **Alt+T**). `src/theme/theme.css` (variables) y `src/theme-light.css` (generado con `frontend/scripts/generar_tema_claro.py`; vuelve a correrlo si cambias colores fijos en los CSS). |
| Teclado | `components/AtajosTeclado.jsx`: **Ctrl+K** paleta, **Alt+1…9** módulos, **/** buscador, **?** ayuda, **Ctrl+Enter** acción principal, **Ctrl+S** guardar, flechas y Enter en tablas. Cualquier botón con `data-atajo="principal"` / `"guardar"` / `"buscar"` responde a esos atajos. |
| Optimizador | `services/cutPlan.js` calcula la secuencia de cortes numerada, los retales aprovechables y verifica que la distribución sea **guillotina pura** (antes ~45 % de las láminas no se podían cortar con escuadradora). `cutOptimizer.js` prefiere siempre soluciones cortables. Plano nuevo con reglas, cortes numerados, retales y zoom (`components/PlanoLamina.jsx`; teclas **C**, **R**, **+ − 0**, **[ ]**). |
| Lector | `components/ImportarFotoModal.jsx` + `backend/routes/lector_foto.js` (puente al microservicio). Botón "Importar desde foto" (**Alt+F**) en Producción → Optimizador. Las correcciones vuelven al lector para que aprenda. |

| Diseño adaptable | `src/theme/responsive.css` (se carga al final y manda sobre los demás CSS): teléfono (≤640 px), tableta (≤1024 px) y portátil pequeño (≤1280 px). Menú lateral en cajón con botón de hamburguesa, barra superior compacta, rejillas a una columna, tablas con desplazamiento interno, ventanas modales a pantalla completa en teléfono, objetivos táctiles de 44 px y campos de 16 px (sin zoom en iOS). Probado a 390, 820 y 1280 px de ancho. |
| Acceso | Login y registro nuevos (`layout/AuthLayout.jsx`, `theme/auth.css`): cálidos y claros. El tema por defecto es claro. |

## Puesta en marcha local

```
# 1) Lector (proyecto lector_cortes):   iniciar_servicio.bat        -> http://localhost:8000
# 2) Backend:    cd backend  && npm install && npm start             -> http://localhost:3000
# 3) Frontend:   cd frontend && npm install && npm run dev           -> http://localhost:5173
```
Variables del backend (`.env`): `LECTOR_URL` (por defecto `http://localhost:8000`) y `LECTOR_CLAVE` (opcional; la misma que el servicio).
Tiempo de búsqueda del optimizador: `OPTIMIZADOR_MS` (por defecto 3500 ms).

## Atajos de teclado

Ctrl+K buscar módulo · Alt+1…9 ir a módulo · / buscador · ? ayuda · Esc cerrar · Alt+T tema · Ctrl+Enter acción principal · Ctrl+S guardar ·
Optimizador: Alt+←/→ paso, Alt+N pieza nueva, Alt+F foto, C cortes, R retales, + − 0 zoom, [ ] lámina.

## Pendiente
- Subir el servicio Lector a la nube (contenedor) cuando se decida.
- Tests automáticos del plan de cortes (`cutPlan.js`) y de la ruta `lector_foto.js`.
- Revisar contraste del tema claro en los módulos poco usados (catálogo, inversiones).
