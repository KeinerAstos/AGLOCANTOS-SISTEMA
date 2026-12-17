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

| Menú (17-dic) | Se quitó el **Dashboard**: al entrar se va a Ventas diarias (`/app` redirige a `/app/ventas`). El menú lateral es un componente de datos (`GRUPOS` en `layout/DashboardLayout.jsx`): grupos más juntos, despliegue animado (altura, flecha y opciones escalonadas; respeta "reducir movimiento"), un solo grupo abierto a la vez. Las clases son `.is-open`/`.is-active` (antes `<details open>`). Alt+1 es ahora Ventas diarias. |

| Diseño compacto (17-dic) | `src/theme/compacto.css` (se carga antes de `responsive.css`) + `components/Icono.jsx` (íconos de línea de un color, `currentColor`). Barra superior de 56 px (antes 118) que muestra el grupo y el módulo actual con su ícono. Menú lateral contraíble (botón junto al logo o **Ctrl+B**; se recuerda en `localStorage` `trazo_menu_colapsado`), con globos de ayuda al contraerlo. Los encabezados de los módulos son una franja delgada con la descripción en una línea y los botones (el título queda oculto a la vista porque ya está arriba). Entrada animada de cada página, tarjetas KPI que se elevan al pasar el mouse, menos relleno en formularios y paneles. Para un módulo nuevo: añadir su clase de encabezado a la lista `:is(...)` de `compacto.css` y su entrada a `GRUPOS`. |

| Facturas canceladas (17-dic) | `pages/FacturasCanceladas.jsx` + `styles/facturas-canceladas.css`. Periodos rápidos (este mes, mes anterior, este año, año anterior, todo) y "Más filtros" (año, mes, fecha de pago/venta, orden); indicadores con comparación contra el periodo anterior; **gráfica de ventas por mes** (total + ganancia en una sola escala, tooltip, clic en un mes = filtrar, "Ver tabla" como alternativa accesible; colores validados con la guía dataviz en claro y oscuro); búsqueda en vivo; filas clicables con margen en color; **detalle en panel lateral** (PDF `/facturas_cancelar/pdf/:id`, enviar por WhatsApp al teléfono del cliente, ↑ ↓ para pasar entre facturas, Esc); **exportar CSV** (todas las páginas del filtro, separador `;` y BOM para Excel); clientes con podio de los 3 primeros, ranking con barras y panel del cliente. Backend: endpoint nuevo `GET /facturas_historial/mensual` (totales por mes del año elegido o de los últimos 12 meses). |
| Optimizador de corte (17-dic) | `pages/ProduccionDespieces.jsx` + `styles/optimizador.css`. **Canto visual**: la pieza dibujada a escala, clic en cada borde (sin canto → flexible → rígido) o en el centro para los 4, con teclado; resumen "L1 F · A1 R". **Validación antes de optimizar**: avisa por fila si la pieza no cabe en la lámina útil (lámina − 2 × margen, considerando giro y veta; dice si cabría girada) o si faltan medidas. **Metros de canto flexible y rígido**, láminas mínimas estimadas, botón **duplicar fila** y barra fija con "Optimizar". Resultados con más contraste y la alternativa **recomendada** marcada (menos láminas y más aprovechamiento). **Paso 4 = orden de producción**: láminas a cortar, cortes y metros de corte, retales aprovechables, canto con compra sugerida (+10 %), miniaturas de cada lámina (clic = ver su plano), listado de piezas, aprobar, PDF color/BN e imprimir (estilo de impresión propio). Se renombró `useAlternative` → `elegirAlternativa` (no es un hook). |
| Inventario negativo en venta rápida (17-dic) | `scripts/permitir_stock_negativo_db.js` ahora corrige también `bi_ventas_bodega_stock` (rechazaba "Stock insuficiente en la bodega seleccionada") y `ai_ventas_bodega_stock` (hacía UPDATE y **no descontaba** si el lote no tenía fila en la bodega; ahora INSERT … ON DUPLICATE KEY UPDATE, igual que crédito y facturada). Se parchea también `migrate_bodegas.js`. **En producción hay que volver a correr** `node backend/scripts/permitir_stock_negativo_db.js` (respalda los triggers en `backups/`). El POS deja vender en negativo en los tres modos y lo avisa. |
| Tienda pública + 3D (17-dic) | Colección 2027 de Canva (8 mesas de noche, 6 escritorios) cargada con `node backend/scripts/sembrar_catalogo_canva.js backend/scripts/datos/catalogo_canva_2027` (fotos, plano de medidas, precio **sugerido al público**; el mayorista y la ganancia NO se publican). Requiere `migrations/20261217_catalogo.sql` (tablas del catálogo para base local + columna `modelo_3d`). Cada mueble trae un modelo 3D por tableros (cm; x = frente, y = alto, z = fondo) y `components/Visor3D.jsx` (three.js 0.170, carga diferida) lo muestra: girar, acercar, vistas 3/4-frente-lado-arriba, abrir cajones, cotas, pantalla completa; los flotantes se ven sobre una pared; sin modelo arma una caja con las medidas. Páginas nuevas: `CatalogoPublico.jsx` (filtros con conteo, orden, foto alterna al pasar el mouse, sello "Ver en 3D") y `ProductoPublico.jsx` (galería + 3D, medidas, acabado, acordeones, relacionados); marco común `TiendaMarco.jsx`, estilos `tienda.css` (prefijo `tnd-`). Arreglos: `catalogo_publico.js` daba precio promocional $0 a todo producto sin promoción (`Number(null)`), y `theme-light.css` invertía los colores de la tienda (texto oscuro sobre fondo oscuro en el inicio): se quitó `catalogo-publico.css` de `scripts/generar_tema_claro.py` y sus reglas del tema. El WhatsApp de la tienda se configura en Catálogo de muebles → configuración (`whatsapp`); sin él no salen los botones de cotizar. |
| POS compartido (17-dic, tarde) | La pantalla de cobro vive en `components/PuntoVenta.jsx` y la usan **Ventas diarias** (modos rápida y facturada) y **Venta a crédito** (`pages/Fianzas.jsx`, un modo). Cada página solo define sus modos: URLs de búsqueda, lotes y clientes, si pide factura, si permite negativo, cómo registrar y sus PDF. **Reglas de cantidad comprobadas contra el servidor:** venta rápida rechaza vender más de lo que hay en la bodega (el POS no deja agregar y lo explica); facturada y crédito sí lo permiten y el lote queda en negativo (el POS lo avisa en tono suave). El disponible descuenta lo que ya está en el ticket del mismo lote. **Fecha:** tarjeta grande arriba (verde = hoy, ámbar = pasada, rojo = futura, con "Usar hoy"), repetida junto al total; si no es hoy, al cobrar pide confirmación con la fecha escrita completa. |
| Ventas como POS (17-dic) | `pages/VentasDiarias.jsx` + `styles/pos.css` (clase raíz `.pos-app`; **no** usar `.pos`, que ya existe en `index.css` para números positivos en verde). Izquierda: buscador (F2) con tarjetas de producto (stock, lotes), "usados recientemente" y un panel para elegir lote (por defecto el más antiguo con existencias), cantidad con − / + y precio con costo y margen. Derecha: ticket fijo con líneas editables (precio, cantidad, quitar), total y botón **Cobrar / Guardar factura** (F9 o Ctrl+Enter). Venta rápida y facturada comparten el ticket; la facturada añade número, cliente y el despiece opcional (plegable). La venta rápida ahora admite varios productos: al cobrar se registra una venta por línea (`POST /ventas`); si una falla, las anteriores quedan registradas y salen del ticket. El precio usado por producto se recuerda en `localStorage` (`trazo_pos_precios`). Los cambios de foco con Enter/F2 son inmediatos (`enfocarYa`) para que no se pierdan teclas al escribir rápido. Prueba de punta a punta hecha con Playwright contra la base local (ventas, factura, stock). |

## Base de datos local (XAMPP / MariaDB)

1. Encender MySQL en XAMPP.
2. Crear la base y cargar el esquema (desde `backend/`):
   ```
   mysql -u root -e "CREATE DATABASE insumosjyk CHARACTER SET utf8mb4;"
   mysql -u root insumosjyk < schema_local.sql
   mysql -u root insumosjyk < migrations/migracion_local.sql
   mysql -u root insumosjyk < migrations/20260802_despieces.sql
   mysql -u root insumosjyk < migrations/20261217_produccion_despieces_local.sql
   ```
   El último archivo crea `produccion_despieces`, `produccion_despiece_piezas` y `produccion_despiece_resultados`. Ningún script del repo las creaba: su estructura se dedujo de `routes/produccion_despieces.js`, así que conviene compararla con la base de Azure.
3. Crear `.env` en la **raíz del repo** (lo leen `server.js` y `scripts/crear_usuario.js`):
   ```
   PORT=3000
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=root
   DB_PASS=
   DB_NAME=insumosjyk
   DB_SSL=false
   JWT_SECRET=<una cadena larga al azar>
   JWT_EXPIRES_IN=8h
   CORS_ORIGINS=http://localhost:5173,http://localhost:4173
   LECTOR_URL=http://localhost:8000
   ```
4. Migraciones con script (desde `backend/`): `node scripts/migrate_bodegas.js`, `migrate_inversiones.js`, `migrate_entrada_multiple.js`, `migrate_despieces.js`, `permitir_stock_negativo_db.js` y `migrate_importador_csv_maestro_v2.js`. Este último lee `backend/.env`: cargar antes las variables en la consola o copiar el `.env` ahí.
5. Usuario de prueba: `node scripts/crear_usuario.js demo@trazo.local "<una-clave-segura>" "Usuario de prueba" admin`. Borrarlo o cambiar la clave antes de publicar.

## Puesta en marcha local

```
# 1) Lector (proyecto lector_cortes):   iniciar_servicio.bat        -> http://localhost:8000
# 2) Backend:    cd backend  && npm install && npm start             -> http://localhost:3000
# 3) Frontend:   cd frontend && npm install && npm run dev           -> http://localhost:5173
```
Variables del backend (`.env`): `LECTOR_URL` (por defecto `http://localhost:8000`) y `LECTOR_CLAVE` (opcional; la misma que el servicio).
Tiempo de búsqueda del optimizador: `OPTIMIZADOR_MS` (por defecto 3500 ms).

## Atajos de teclado

Ctrl+K buscar módulo · Alt+1…9 ir a módulo (Alt+1 = Ventas diarias) · / buscador · ? ayuda · Esc cerrar · Alt+T tema · **Ctrl+B contraer/expandir el menú** · Ctrl+Enter acción principal · Ctrl+S guardar ·
Ventas diarias y Venta a crédito: **F2** buscar producto · ↑ ↓ + Enter elegir · Enter cantidad → precio → agregar · Esc cerrar producto · **F9** (o Ctrl+Enter) cobrar.
Facturas canceladas: en el detalle, ↑ ↓ factura anterior/siguiente · Esc cerrar.
Optimizador: Alt+←/→ paso, Alt+N pieza nueva, Alt+F foto, C cortes, R retales, + − 0 zoom, [ ] lámina.

## Pasar a producción (checklist)

Los cambios de esta rama tocan la base de datos. En el servidor de producción, **en este orden** (desde la raíz del repo, con el `.env` de producción):

1. **Respaldar la base** antes de cualquier cambio.
2. **Inventario negativo en venta rápida** (los triggers de facturada y crédito ya estaban; ahora también venta rápida):
   `node backend/scripts/permitir_stock_negativo_db.js` — guarda un respaldo de los triggers en `backups/` y los recrea. Sin este paso, la venta rápida sigue rechazando "Stock insuficiente en la bodega seleccionada" y no descuenta los lotes sin entradas registradas.
3. **Visor 3D de la tienda**: si las tablas del catálogo ya existen, basta con
   `ALTER TABLE catalogo_productos ADD COLUMN IF NOT EXISTS modelo_3d LONGTEXT NULL;`
   (en una base nueva, correr `backend/migrations/20261217_catalogo.sql` completo).
4. **Cargar la colección 2027** (14 muebles con fotos, plano de medidas, precio público y modelo 3D):
   `node backend/scripts/sembrar_catalogo_canva.js backend/scripts/datos/catalogo_canva_2027`
   Copia las imágenes a `backend/storage/catalogo/`. Se puede repetir: si el mueble ya existe, lo actualiza.
5. **Instalar dependencias del frontend** (se agregó `three@0.170.0`): `cd frontend && npm install && npm run build`.
6. **Reiniciar el backend** (hay rutas nuevas o cambiadas: `/facturas_historial/mensual`, `catalogo_publico.js`).
7. **Configurar el WhatsApp de la tienda** en *Catálogo de muebles → configuración* (clave `whatsapp`); sin él no aparecen los botones de cotizar.
8. **No usar** en producción `backend/migrations/20261217_produccion_despieces_local.sql` si las tablas `produccion_despiece*` ya existen: es solo para montar una base local (estructura deducida del código).

## Estado del repositorio

- Rama `trazo` subida a GitHub (`origin/trazo`) el 17-dic-2026; `main` sin cambios. Para integrarla: pull request de `trazo` a `main`.
- No se suben (están en `.gitignore`): `.env`, `backups/`, `backend/storage/` (copia de trabajo de las imágenes; las originales están en `backend/scripts/datos/catalogo_canva_2027/`), `node_modules`, `frontend/dist`.
- La clave del usuario de prueba no está en el repo: se crea con `crear_usuario.js` y una clave propia.
- El proyecto del lector (`lector_cortes`) vive aparte y no es un repositorio git.

## Notas de la base local de pruebas

- Base `insumosjyk` en XAMPP, con datos **de ejemplo** creados solo para probar: 8 productos (melaminas, cantos, bisagras…), 8 clientes, ~90 facturas pagadas (números 5000–5079 y 7771–7802, algunas con fecha futura de diciembre de 2026), ventas a crédito y lotes en negativo. Nada de esto existe en producción.

## Pendiente
- Fotos de la tienda en mejor resolución: el enlace de Canva dejó exportar una sola vez (~800 px). Con el diseño compartido con permiso de descarga se pueden reemplazar en `backend/scripts/datos/catalogo_canva_2027/` y volver a correr el script de carga.
- Unidad de medida por producto (m, láminas, cajas): hoy todo se muestra en "un.".
- Subir el servicio Lector a la nube (contenedor) cuando se decida.
- Tests automáticos del plan de cortes (`cutPlan.js`), de la ruta `lector_foto.js` y del punto de venta.
- Avisos de lint que ya existían: carga de proyectos en `ProduccionDespieces.jsx`, variables sin uso en `DespieceSketchCut.jsx`, `export const MODULOS` en `AtajosTeclado.jsx`.
- Revisar contraste del tema claro en los módulos poco usados (catálogo admin, inversiones).
