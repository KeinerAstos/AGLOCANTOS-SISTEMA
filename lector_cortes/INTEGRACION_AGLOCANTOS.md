# Integración con AGLOCANTOS-SISTEMA

Repo analizado: https://github.com/KeinerAstos/AGLOCANTOS-SISTEMA (clonado en `C:\Users\46258390\Downloads\aglocantos_repo\`, solo lectura; no se ejecutó nada de ese repo).
Analizado el 2026-12-16 leyendo estructura, `server.js`, rutas de producción/despieces, esquema SQL, importadores del frontend y el pipeline. Son ~15.700 líneas de backend; no se leyó todo línea a línea.

## 1. Qué es AGLOCANTOS

| Capa | Tecnología |
|---|---|
| Backend | Node 22, Express 5, MySQL (`mysql2`), JWT (`jsonwebtoken`), `multer`, `pdfkit`, `pdf-lib`, `pdfjs-dist` |
| Frontend | React 19, Vite 8, React Router 7, Chart.js (sin TypeScript) |
| Despliegue | Azure App Service (Linux) por Azure Pipelines (`azure-pipelines.yml`, rama master): build del backend y del frontend, empaqueta y despliega ambos juntos; Express sirve `frontend/dist` |
| Auth | `Authorization: Bearer <JWT>`; todas las rutas privadas pasan por `authMiddleware` |

Módulos (rutas): auth, clientes, bodegas y traslados, inventario y lotes, ventas (facturadas, crédito, fianza, canceladas, historial, operación), inversiones, reportes, catálogo público/administrable, **despieces SketchCut** (lee PDF de SketchCut, `despieces.js`, `sketchcutParser.js`) y **producción/despieces** (`produccion_despieces.js`, `cutOptimizer*.js`).

## 2. El módulo donde encaja el lector: Producción / Despieces

`POST /produccion/despieces` guarda un proyecto con sus piezas; `POST /produccion/despieces/optimizar` corre el optimizador (guillotina, estrategias, kerf, retales) y `/:id/pdf` genera el plano.

Proyecto: `nombre, cliente, material, espesor_mm (15), lamina_largo_mm (2440), lamina_ancho_mm (1830), kerf_mm (3.2), margen_mm (10), retal_min_*`.
Pieza: `codigo_pieza, descripcion, largo_mm, ancho_mm, cantidad, rotar, veta (LIBRE|FIJA), canto_largo_1, canto_largo_2, canto_ancho_1, canto_ancho_2` con valores `NINGUNO | FLEXIBLE | RIGIDO`.

Hoy las piezas entran por una tabla editable, **pegar texto** (`parsePaste`) o **CSV de Maestro** (`parseMaestroCsv`). No existe entrada desde fotos de cuaderno: es exactamente lo que resuelve este proyecto.

### Correspondencia con lo que lee nuestro lector
| Lector (por renglón) | AGLOCANTOS |
|---|---|
| cantidad | `cantidad` |
| largo, ancho (cm en las hojas) | `largo_mm`, `ancho_mm` (×10) |
| cantos 0/1 (largo1, largo2, ancho1, ancho2) | `canto_largo_1/2`, `canto_ancho_1/2`; el tipo (RIGIDO/FLEXIBLE) se toma del encabezado de la hoja ("canto flexible") o de la nota del renglón ("Rígido") |
| nota ("no importa veta") | `veta = LIBRE` / `descripcion` |
| encabezado ("183x244 15mm", color, "2 caras forradas") | proyecto: lámina 1830×2440 mm, espesor 15, material |
| revisar / confianza | campo de advertencia en la tabla para que la persona confirme |

Ya está hecho en el microservicio: `GET /exportar/{id}?unidad=cm&tipo_canto=FLEXIBLE&veta=LIBRE` devuelve `{piezas: [...]}` con esos nombres de campo, listo para el `POST /produccion/despieces`.

## 3. Plan de integración (de menor a mayor esfuerzo)

1. **Fase 1 – Importar foto en Producción/Despieces (sin tocar el optimizador).**
   - Backend Node: nueva ruta `POST /produccion/despieces/leer-foto` (con `authMiddleware`) que reenvía la foto al microservicio (`LECTOR_URL`, `LECTOR_CLAVE` en variables de entorno; el microservicio **no** se expone a internet) y devuelve las filas.
   - Frontend: botón "Importar desde foto" junto a "Pegar" y "CSV Maestro" (`ProduccionDespieces.jsx`): subir foto, ver cada renglón con su recorte, corregir, "Usar estas piezas" (rellena la tabla de piezas) y enviar correcciones (`POST /correcciones/{id}`).
2. **Fase 2 – Encabezado → proyecto.** Detectar tamaño de lámina, espesor, color y tipo de canto del título de la hoja para prellenar el proyecto.
3. **Fase 3 – Aprendizaje continuo.** Las correcciones quedan en `cola_produccion/`; `importar_produccion.py` + `mejorar.py` reentrenan; `POST /recargar`.
4. **Fase 4 – Operación.** Cola de trabajos, métricas de precisión por cliente, historial de lecturas en MySQL, usuarios/roles ya existen en AGLOCANTOS (reutilizar).

## 4. Despliegue (decisión pendiente)

El lector es Python + PyTorch (imagen ~2–3 GB con CPU). Azure App Service del pipeline actual solo despliega Node. Opciones:
- **Azure Container Apps / App Service para contenedores** con un Dockerfile del microservicio (recomendado: escala y se actualiza aparte).
- Una VM pequeña (4 vCPU / 8 GB) con el servicio detrás de la red privada.
- En ambos casos: variable `LECTOR_CLAVE`, acceso solo desde el backend Node, y volumen persistente para `lector.pt`, `filtro_texto.joblib`, `cola_produccion/` y `datos/`.
Latencia actual: 10–20 s por foto en CPU; con varias fotos simultáneas hace falta cola o varias réplicas.

## 5. Observaciones sobre el repo AGLOCANTOS (para el equipo, sin cambiar nada)

- **Seguridad.** `imprimir_pdf_fianza` es público ("porque `window.open()` no envía Bearer"): las facturas deberían abrirse con un enlace firmado de corta duración. El CORS acepta cualquier origen cuyo host coincida con el de la petición (permisivo; mejor lista fija en producción). El JWT sale de `JWT_SECRET` (bien) pero conviene fijar expiración y rotación.
- **Pruebas.** `tests/app.test.js` prueba JWT/bcrypt, no la aplicación; el pipeline tiene `npm audit` y `npm test` con `continueOnError: true`, así que nunca bloquean un despliegue.
- **Mantenibilidad.** Rutas duplicadas por versiones (`ventas` y `ventas_bodegas`, `cutOptimizer`/`Legacy`/`V2Core`), archivos de 1.000–1.400 líneas (`inversiones.js`, `ProduccionDespieces.jsx`), migraciones sueltas en `scripts/` y SQL sin herramienta de versionado; `schema_local.sql` no incluye las tablas de producción.
- **README.** Rutas locales de un solo equipo (`C:\Users\Keiner Astos\...`).
- Lo bueno: `.gitignore` correcto (no hay `.env` ni secretos en el repo), pipeline de CI/CD funcional, módulos bien separados por rutas y servicios, validación de entradas en producción/despieces, transacciones en el guardado.

## 6. Próximos pasos propuestos
1. Confirmar dónde se desplegará el microservicio (contenedor Azure o VM).
2. Hacer la Fase 1 en una rama del repo AGLOCANTOS (ruta Node proxy + modal React).
3. Dockerfile del microservicio y pipeline para construirlo.
4. Seguir mejorando el modelo con las fotos de producción (meta 80 % y luego 90 %).
