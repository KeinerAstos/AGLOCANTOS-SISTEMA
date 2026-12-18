# Lector de cortes — documentación y contexto del proyecto

Última actualización: 2026-12-17. Léelo completo antes de tocar datos, entrenar o cambiar código.
**Para entrenar en otro equipo (más núcleos o GPU): ver §15.** Novedades del 17-dic (QMNIST, preentrenamiento, GPU): §14.

## 1. Qué es

Lector **offline** (CPU, sin internet) de fotos de cuadernos cuadriculados con listas de cortes de carpintería, escritas a mano.
Entrega por renglón: **cantidad / largo / ancho**, **cantos** (largo1, largo2, ancho1, ancho2 = 0/1), **nota** y el motivo para revisar.
Meta del usuario: precisión 90–100 %, mejorando "poco a poco"; en producción la gente sube la foto, corrige el `.txt`/la web y el modelo aprende de eso.
Umbral acordado para empezar a usar `mejorar.py` en producción: **80 %** en la prueba.

## 2. Estado actual (2026-12-17 tarde: **165/208 = 79,3 %** con el preentrenamiento, ver §14; la tabla de abajo es la historia anterior)

| Qué | Valor |
|---|---|
| Precisión en `prueba/` (**208** renglones, 23 hojas nunca entrenadas; incluye 42 renglones del estilo "Piezas de") | **73,6 %** (153/208), modelo `lector.pt`. En la prueba anterior de 166 renglones daba 77,1 % |
| Historia | 43 → 55 → 63 → 68 → 71 → 73,5 → 74,7 → 75,9 → 76,5 % |
| Renglones corregidos en `datos/` | ~1.340 (la mayoría transcritos por Claude, el resto por el usuario) |
| Fotos | 267 en `fotos/` (+ `fotos_prueba/`) |
| Entrenamientos recientes | los dos últimos (con +105 renglones, y con guion sintético corto) fueron rechazados por 1 renglón (ruido de la prueba ±2–3) |

Errores que dominan: hoja88 (escritor con guion `-` leído como `=`; 22 de los 166 renglones), frases "2 tablas de 72 por 32" (hoja138), decimales (punto pequeño perdido, `7.5` → `75`), cantidad alucinada.

## 2b. Cambios de la última sesión (para quien llegue de otra conversación)

- Proyecto **reorganizado** (ver §3). Todo el código importa con `from lector import X`.
- **Filtro medida/texto** (`lector/filtro_texto.py`, `filtro_texto.joblib`): el usuario pidió que no le salgan títulos/anotaciones al revisar.
- **Microservicio** FastAPI (`servicio/`) para llamarlo desde una página web.
- Sintético: guion corto a media altura, **punto decimal a media altura** (`66·6`, pedido del usuario), más peso al estilo con guion.
- `revisar.py` ahora guarda lo que se descarta en `datos/descartadas.txt` (negativos para el filtro).
- `preparar_tanda.py` excluye texto con el filtro; `lote_claude.py` solo muestra renglones con formato válido.
- Un `mejorar.py` (mejorar12) estaba corriendo al escribir esto: revisar `versiones/historial.csv` y `archivo/logs/mejorar12.log`.

## 2c. Integración con el sistema del usuario (AGLOCANTOS)

**Web local (17-dic):** XAMPP (MySQL) con la base `insumosjyk`, `.env` en la raíz del repo (`AGLOCANTOS-SISTEMA/.env`, ignorado por git). Usuario de prueba `demo@trazo.local` (rol admin). Pasos completos para montarla en otro equipo: `docs/TRAZO.md` del repo, sección "Base de datos local". Cambios de la web de ese día: se quitó el Dashboard (al entrar se va a Ventas diarias), menú lateral más compacto y con despliegue animado.

El lector está pensado para integrarse a **AGLOCANTOS-SISTEMA** (Node/Express + MySQL + React, Azure), módulo *Producción/Despieces*. Análisis y plan en `INTEGRACION_AGLOCANTOS.md`. El microservicio expone `GET /exportar/{id}` con las piezas en el formato de ese módulo (`largo_mm`, `ancho_mm`, `cantidad`, cantos `NINGUNO|FLEXIBLE|RIGIDO`). Repo clonado (solo lectura) en `C:\Users\46258390\Downloads\aglocantos_repo\`.

## 3. Estructura de carpetas

```
Comandos (raíz):  lote.py  revisar.py  mejorar.py  entrenar.py  leer.py  medir_prueba.py
                  importar_txt.py  ingresar_fotos.py  orientacion.py  iniciar_servicio.bat
lector/           código interno: modelo, cuaderno (detección), formato, decodificar, recortar, notas,
                  sintetico, contexto, listado, leer, orientacion, filtro_texto
servicio/         microservicio HTTP (app.py)
herramientas/     apoyo: preparar_tanda, lote_claude, aplicar_claude, ap, analizar_errores,
                  entrenar_filtro, importar_produccion, sembrar_*, montaje
datos/            recortes + etiquetas.csv, confianza.csv, cantos.csv, notas.csv, revisadas.txt,
                  descartadas.txt, tanda.txt   (NO tocar mientras corre revisar.py o mejorar.py)
prueba/           166 renglones de prueba (NUNCA se entrenan)
fotos/ fotos_prueba/ salida/ (un .txt/.csv/_lineas.jpg por foto) resultado.csv
versiones/        modelos aceptados + historial.csv + entrenadas.txt
cola_produccion/  correcciones de la web pendientes de importar (se crea sola)
archivo/          logs, imágenes temporales, modelos y código viejos (borrable)
recursos/         trocr_small (lee notas), mnist, hasy_simbolos.pkl y qmnist_escritores.pkl (sintético);
                  descargas/ = archivos originales (qmnist/*.gz, hasy), borrables una vez generados los .pkl
lector.pt  filtro_texto.joblib  parametros.json  rotaciones.csv  hojas_excluidas.txt
```

## 4. Cómo funciona

1. **Detección** (`lector/cuaderno.py`, clásica): máscara de tinta por baldosa, columnas, renglones, cantos (raya horizontal = canto por el largo, vertical = por el ancho). `_agregar_cantidad_del_margen` incluye la cantidad escrita aparte en el margen si ≥3 renglones o ≥30 % de la columna coinciden.
2. **Lectura** (`lector/modelo.py`): CRNN (CNN + 1 capa biGRU) + CTC, entrada 64×512, alfabeto `0123456789.,x=)>-fondes ` (con espacio). `cargar_pesos` mapea checkpoints de alfabetos viejos.
3. **Decodificación con reglas** (`lector/decodificar.py` + `lector/formato.py`): beam search que prefiere la mejor hipótesis **válida**; `gap` frente a la mejor libre decide si es medida o nota.
4. **Filtro medida/texto** (`lector/filtro_texto.py`): GradientBoosting sobre ocho características (válido, confianza, gap, longitud, fracción de dígitos, "x", tinta). Si `prob_medida < 0.35` el renglón se trata como nota. AUC 0,87–0,98, detecta ~57–67 % del texto (pocos ejemplos negativos: ~30).
5. **Notas** (`lector/notas.py`): TrOCR small offline lee el texto.
6. **Orientación** (`lector/orientacion.py`): manual en `rotaciones.csv`; el giro automático es poco fiable.

### Formatos que debe leer
`2=201.5x14`, `2)201.5x14`, `2-201.5x14`, `2 201.5x14` (espacio = cantidad aparte), `2de72x32` ("2 tablas de 72 por 32"; "por" cuenta como x, palabras como piezas/tablas no se escriben), `130x57=1`, `130x57>1` (flecha = `>`), `130x57-1`, sin cantidad (`75x45`, se marca), fragmentos `x37`/`37x` ("medida incompleta"), coma ≡ punto, ½ = .5. Medidas 1–250, cantidad 1–99. Texto tras la medida = nota. Las reglas se editan en `parametros.json`.

## 5. Flujos de trabajo

**Mejorar el modelo (ciclo habitual)**
```
python lote.py fotos                          # lee todo (opcional --rehacer)
python herramientas/preparar_tanda.py --hojas 30 --por-hoja 2 --semilla N   # tanda a revisar (sin texto)
python revisar.py                             # el usuario corrige (Enter ok, \ descarta, v contexto, Esc sale)
python mejorar.py --forzar --pasos 3000       # reentrena (~25 min) y acepta solo si no empeora en prueba/
python herramientas/entrenar_filtro.py        # reentrena el filtro de texto con los descartes nuevos
python medir_prueba.py                        # errores en la prueba
python herramientas/analizar_errores.py       # errores por estilo/hoja
```
**Transcripción por Claude**: `python herramientas/lote_claude.py 16 0` genera `pendientes_0.jpg` (16 renglones); se transcribe y se anota con `python herramientas/ap.py 0 "txt1|txt2|-|..."` (`-` = descartar) → `claude_transcripcion.csv`; luego `python herramientas/aplicar_claude.py` (solo si no hay python/revisar/mejorar corriendo).

**Producción (web)**: ver §6. Las correcciones llegan a `cola_produccion/` → `python herramientas/importar_produccion.py` → `python mejorar.py`.
Desde el 18-dic el servicio guarda además, por cada trabajo, la foto (`foto.jpg`) y un recorte a color de cada renglón (`<renglón>_color.jpg`, `cuaderno.recortar_color`, solo para mostrar en la web; el modelo sigue usando el recorte en gris). Cada "Guardar correcciones" rehace las etiquetas desde lo que leyó el modelo (`etiquetas_lector.csv`), así que guardar varias veces no deja etiquetas viejas. Reentrenar es manual, cada cierto tiempo, cuando haya varias hojas en la cola (no mientras corre `mejorar.py`).

## 6. Microservicio (`servicio/app.py`)

Iniciar: `iniciar_servicio.bat` o `python -m uvicorn servicio.app:app --port 8000`. Docs: `http://localhost:8000/docs`.

| Endpoint | Qué hace |
|---|---|
| `POST /leer` (foto, rotacion 0/90/180/270) | crea trabajo y devuelve filas: tipo corte/nota/fondos, cantidad, largo, ancho, cantos[4], nota, revisar, prob_medida, recorte |
| `GET /recorte/{id}/{archivo}` | PNG del renglón |
| `POST /correcciones/{id}` | lista completa corregida; guarda en `cola_produccion/<id>`; lo marcado como nota alimenta al filtro |
| `POST /recargar` | recarga `lector.pt` |
| `GET /exportar/{id}?unidad=cm&tipo_canto=FLEXIBLE&veta=LIBRE` | piezas en el formato de AGLOCANTOS (mm) |
| `GET /salud` | estado |

Seguridad: `LECTOR_CLAVE` (cabecera `X-API-Key`), `LECTOR_ORIGENES` (CORS). Límite 25 MB; trabajos se borran a las 48 h. Un solo proceso lee una foto a la vez (~10–20 s en CPU): con muchos usuarios hace falta cola/réplicas. No hay usuarios ni base de datos.

## 7. Reglas aprendidas (no repetir errores)

- **Nunca** abrir un CSV con `"w"` antes de leerlo (ya se borró `etiquetas.csv` una vez; hay copias en `archivo/respaldos/`). Escribir a temporal y reemplazar.
- No tocar `datos/` con `revisar.py` o `mejorar.py` corriendo.
- `prueba/` **nunca** se entrena ni se corrige (las hojas 88, 138, 55, 29, 173, 73… son de prueba). `mejorar.py` solo acepta si no empeora ahí; ±2–3 renglones es ruido.
- El giro automático se equivoca: fijar a mano con `python orientacion.py hojaNN grados`. Facturas/ruido en `hojas_excluidas.txt` (205, 219, 228).
- `cv2.ROTATE_90_CLOCKWISE == 0`: comprobar `is None`, no truthiness.
- Unir columnas pegadas o quitar renglones angostos rompió hojas de 2 columnas: descartado.
- Al editar con scripts en Windows cuidar CRLF y comillas con `\n` (rompió `revisar.py` una vez).

## 8. Pendiente / ideas (por valor)

1. Más escrituras distintas con guion, frases "de" y punto decimal pequeño/medio (lo que más sube).
2. Ensamblar/promediar 3–5 modelos; mejor decodificación por dígitos.
3. Más resolución para decimales; prueba más grande (300+ renglones, más escritores).
4. Hojas con medida y "=N" en columnas separadas (hoja226, hoja111); escritura diagonal; orientación automática fiable.
5. Web: pantalla de revisión, cola de trabajos, usuarios; confianza calibrada para aceptar sin revisar; exportar a Excel/CSV del taller.
6. Más ejemplos de texto para el filtro (descartar al revisar).

## 9. Comandos de referencia rápida

`python medir_prueba.py` · `python herramientas/analizar_errores.py` · `python importar_txt.py` (correcciones de los `.txt` de `salida/`) · `python ingresar_fotos.py` (meter fotos nuevas).

## 10. Detección "Piezas de" (2026-12-16)

Hojas tipo "2 Piezas   de   103,6 x 9 ⇒ no importa veta" partían cada línea en dos columnas. `cuaderno._unir_cantidad_con_medida` junta el trozo de la izquierda con la medida solo si la unión se lee como UNA medida (un `x`); se activa pasando `texto_fn` (`leer.lee_una_medida(red)`) a `cuaderno.encontrar/leer_hoja`. **No re-leer con `--rehacer` la hoja128**: tiene renglones revisados y los nombres cambiarían. Copia previa del código: `archivo/codigo_viejo/cuaderno_antes_piezas.py`.

## 11. Estado al 2026-12-16 (sesión autónoma larga)

- **Prueba ampliada**: se añadieron 4 hojas del estilo "N Piezas de A x B ⇒ no importa veta" (hoja299, 306, 307, 310; 42 renglones) a `prueba/` y se sacaron de `datos/`. El modelo acierta ~45 % ahí vs ~80 % en el resto: ese estilo es el mayor margen de mejora. Errores típicos: dígitos (40→4, 3→5), no la estructura.
- **Hojas "Piezas de"** (lista en `hojas_piezas.txt`, 33 hojas): `lote.py` las lee con unión forzada + extensión hacia la izquierda (`cuaderno._unir_cantidad_con_medida`, `_extender_a_la_izquierda`) para que el recorte lleve la línea completa (cantidad + "Piezas de" + medida). Para volver a leer hojas concretas: `python herramientas/releer_hojas.py hojaNN ...` (respalda csv, renombra las revisadas como `hojaNNv1_...`, borra el resto y relee).
- **Datos externos**: HASYv2 (símbolos reales x, -, >, punto medio) en `recursos/hasy_simbolos.pkl`, usado en `sintetico.py` (descarga original en `recursos/descargas/`, borrable). Sintético: punto a media altura, guion corto, "Piezas de" con nota final.
- **Experimentos que NO ayudaron** (no repetir): promediar pesos de varios modelos (solo ayudó +1 una vez), TTA con desplazamientos/escalas, guion sintético más corto por sí solo, subir los pasos de 3000.
- **Filtro medida/texto**: `lector/filtro_texto.py`; reentrenar con `python herramientas/entrenar_filtro.py` tras cada tanda (usa `datos/descartadas.txt`).
- **Microservicio**: `servicio/app.py` + `GET /exportar/{id}` (formato AGLOCANTOS). Ver `INTEGRACION_AGLOCANTOS.md`.
- **Mejor camino a 90 %**: más datos reales de escritores distintos (la web de producción los genera al corregir) y, con GPU, un modelo más grande con mayor resolución de entrada (hoy 64×512 comprime las líneas largas "Piezas de" y pierde dígitos/decimales).

## 12. Cierre de sesión 2026-12-16 (noche)

- Modelo aceptado: **158/208 = 76,0 %** en la prueba ampliada (confianza >= 0,95 acierta ~98 %).
- Web AGLOCANTOS (rama local `trazo`, carpeta `C:\Users\46258390\Downloads\aglocantos_repo\AGLOCANTOS-SISTEMA`): tema claro/oscuro, login nuevo, atajos de teclado, importar desde foto, plano de láminas con plan de cortes guillotina, diseño adaptable. Guía en `docs/TRAZO.md` de ese repo. `backend/scripts/crear_usuario.js` crea usuarios de prueba.
- Pendiente en el lector: hojas 300/301/305 (estilo "Piezas de") no se autodetectan; están en `hojas_piezas.txt` para leerlas con `herramientas/releer_hojas.py`. La detección automática usa solo el modelo (una regla geométrica dio falsos positivos y se retiró).
- Puertos de prueba usados: 8000 (lector), 3000 (backend), 4173/5173 (web). No dejar procesos corriendo al terminar.

## 13. Sesión 2026-12-16/17: transcripción manual por Claude y techo del 76-77 %

**Estado final:** modelo instalado `lector.pt` = **160/208 = 76,9 %** (prueba ampliada de 208 renglones; versión `versiones/lector_20261216_1945.pt`, entrenado con 1703 renglones). `mejorar22` aceptado (+2); `mejorar21` (156) y `mejorar23` (159, con 1808 renglones) rechazados. Historial en `versiones/historial.csv`. Ruido de la prueba: ±2-3 renglones. No hay procesos corriendo.

**Meta del usuario:** llegar al menos al 80 %. Autorizó que Claude mirara las fotos y transcribiera él mismo. No se alcanzó: seis vueltas seguidas quedaron entre 75 y 77 %.

**Método de transcripción por Claude (funciona, pero con rendimientos decrecientes):**
1. `python herramientas/lote_todo.py N inicio` hace hojas de contacto `pend_<inicio>.jpg` de renglones sin revisar, **sin** el filtro de `datos/tanda.txt` (la variable `F=hoja277,hoja280` limita a esas hojas; el índice `inicio` es sobre la cola que queda, que se encoge al transcribir). El original `lote_claude.py` sí respeta `tanda.txt`.
2. Claude mira la imagen y agrega líneas `recorte.png;etiqueta` a `claude_transcripcion.csv` (solo las que se ven completas y claras; se omiten texto, recortes cortados y dígitos dudosos).
3. `python herramientas/aplicar_claude.py` las aplica (no pisa lo revisado por personas; no correr con `revisar.py` abierto).
4. `python mejorar.py --forzar --pasos 3000` (~15 min con 4 procesos; solo instala si no empeora la prueba).
Convenciones de etiqueta: `c=LxA`, `c)LxA`, `c-LxA`, `c LxA` (cantidad suelta en el margen), `cdeLxA` ("N piezas de"), `LxA=c`; decimales con punto; ½ = .5; la raya final de canto NO se etiqueta; el punto a media altura = decimal.

**Hallazgos:**
- Las hojas estilo "Piezas de" se corrigieron en esta sesión: se agregaron a `hojas_piezas.txt` 277, 280, 293, 308, 311 y se releyeron con `releer_hojas.py`. Los recortes de la columna c1 quedan completos; los de la columna c0 de hoja277 siguen cortados a la derecha (la medida queda fuera del recorte): pendiente de detección.
- Muchas hojas de la cola de revisión son solo texto o cuadrícula (hoja284, 230, 311 parcial, 170, 267): su contenido sirve como negativos para `entrenar_filtro.py`, no para el lector. hoja251 tiene un diseño fragmentado (líneas partidas en columnas): no se transcribió.
- Escritores que confunden: "9" y "2" similares (hoja216), "1" con base (hoja232, 251), "7" con tachón, ½ escrito como fracción (`51½`, `32½`).
- Rendimiento: ~+0,5 a +1 pt por vuelta con datos del mismo tipo; luego se estanca. Experimentos sin efecto (no repetir): promediar modelos aceptado+rechazado (157), más pasos, más datos de las mismas hojas.

**Qué falta para pasar de 80 %:**
1. **Fotos nuevas de escritores distintos** (lo que más subió antes: las 64 fotos del zip dieron +3-5 pts). Flujo: `python ingresar_fotos.py` / `lote.py`, luego transcribir/revisar y `mejorar.py`.
2. **Correcciones de producción** (cada corrección en la web se guarda en `cola_produccion/`; importar con `herramientas/importar_produccion.py`).
3. **Más resolución y modelo más grande** (hoy 64×512 comprime las líneas largas y la mayoría de errores son dígitos). Entrenar en CPU tarda horas; opción nocturna en el equipo del usuario o GPU alquilada. Propuesto al usuario, sin decisión todavía.

**Archivos nuevos/cambiados:** `herramientas/lote_todo.py`, `hojas_piezas.txt` (+5 hojas), `claude_transcripcion.csv` (~1400 líneas acumuladas), `salida/mejorar21-23.log`. `datos/tanda_vieja.txt` fue restaurado a `datos/tanda.txt`.

## 14. Sesión 2026-12-17: datasets externos, preentrenamiento y GPU

**Datasets públicos revisados** (para complementar `datos/`):

| Dataset | Qué trae | Licencia | Estado |
|---|---|---|---|
| **QMNIST** (github.com/facebookresearch/qmnist) | 120k dígitos NIST con **id del escritor** (1.074 escritores) | libre (como MNIST/NIST) | **en uso** |
| EMNIST Digits (NIST) | 280k dígitos | libre | no descargado (sin id de escritor) |
| MathWriting (Google, 2024) | 230k expresiones reales con `-`, `=`, `.`, `×` | CC BY-NC-SA (**no comercial**) | candidato para experimentar |
| CROHME 2019 (TC11) | ~10k expresiones (InkML) | académica | candidato |
| ORAND-CAR-2014 (cheques Uruguay/Chile) | ~11,7k importes manuscritos | investigación, a pedido | candidato |
| CVL Digit Strings (Zenodo) | ~1.262 cadenas, ~120 escritores | CC BY-NC (**no comercial**) | candidato |
| DIDA, HWD+ | dígitos históricos / alta resolución | revisar | candidatos |
| HASYv2, MNIST | símbolos / dígitos | — | ya en uso |

Si el lector se usa comercialmente (AGLOCANTOS), los "no comercial" solo sirven para experimentar.

**QMNIST en el sintético:**
- `python herramientas/preparar_qmnist.py` lee `recursos/descargas/qmnist/*.gz` y crea `recursos/qmnist_escritores.pkl` (40 MB, `{escritor: {"0": [imgs], ...}}`).
- `lector/sintetico.py` (`_escritores_qmnist`): el 60 % de los renglones usa dígitos reales; de esos, el 75 % toma **todos los dígitos de una sola persona** (antes se mezclaban personas en un renglón). Si el `.pkl` no existe, funciona como antes.
- Resultado como ajuste fino normal (`mejorar.py`, 3000 pasos): **159/208, rechazado** (empate dentro del ruido). Con ajuste fino el sintético pesa poco frente a los reales.

**Preentrenamiento largo:** `python herramientas/preentrenar.py [--pasos-pre 20000] [--pasos-fino 6000] [--procesos N]`
1. Fase 1: modelo NUEVO desde cero, solo sintético (con QMNIST). Guarda `versiones/pre_<fecha>.pt` y mide cuánto lee solo con sintético.
2. Fase 2: ajuste fino con `datos/` desde ese modelo.
3. Mide en `prueba/` y lo instala solo si **supera** al actual (estricto: el empate no basta). Si no, restaura el anterior. Respaldo en `versiones/lector_antes_<fecha>.pt`, historial en `versiones/historial.csv` (columna "nuevas" = `preentreno`).
- En este equipo (CPU, 4 procesos) son ~7,5 min por cada 1.000 pasos, unas 3 h en total. Primera corrida lanzada el 17-dic a las 08:57: log en `salida/preentreno_qmnist.log`.
- **Resultado (17-dic, 20.000 + 6.000 pasos): ACEPTADO, 165/208 = 79,3 %** (antes 160 = 76,9 %; +5, fuera del ruido). Solo con sintético (fase 1) ya leía 61/208 = 29,3 %. Instalado como `lector.pt` (= `versiones/lector_20261217_0857.pt`); el preentrenado está en `versiones/pre_20261217_0857.pt`. **Lección:** preentrenar desde cero con el sintético bueno y luego afinar rinde más que seguir afinando el mismo modelo (6 vueltas estancadas en 75–77 %).
- Siguiente paso natural: más pasos de fase 1 (el otro equipo corre 30.000 + 8.000) y, si sube, probar más resolución. Ojo: el otro equipo compara contra 160 (el modelo que se llevó); para que sirva aquí tiene que superar **165**.

**Entrenamiento en GPU** (`entrenar.py`): si hay una tarjeta NVIDIA con CUDA y se usa `--procesos 1`, entrena en la GPU (`--cpu` lo evita). Con GPU sube solo los generadores de imágenes (`--workers`), y el modelo se guarda siempre en formato CPU, así que `lector.pt` sirve en cualquier equipo. `mejorar.py` y `preentrenar.py` eligen solos 1 proceso si hay GPU y 4 si no. `modelo.cargar_pesos` abre con `map_location="cpu"`. **El camino GPU no se probó** (este equipo no tiene); el de CPU sí.

**Bug corregido:** `python entrenar.py --reales datos/` sin `--desde` fallaba (`UnboundLocalError`, la variable local `modelo` tapaba al módulo). `mejorar.py` siempre pasa `--desde`, por eso no se notaba. La variable ahora se llama `base`.

## 15. Entrenar en otro equipo (más recursos)

**Qué copiar** (la carpeta completa `lector_cortes` es lo más fácil, ~900 MB; lo imprescindible para entrenar):
`entrenar.py mejorar.py medir_prueba.py leer.py parametros.json rotaciones.csv hojas_excluidas.txt lector.pt requirements.txt`
`lector/ herramientas/ datos/ prueba/ versiones/ recursos/mnist/ recursos/hasy_simbolos.pkl recursos/qmnist_escritores.pkl`
(`recursos/trocr_small` solo hace falta para leer notas; `archivo/`, `fotos/`, `salida/` no hacen falta para entrenar.)

**Instalar** (Python 3.11–3.13):
```
pip install -r requirements.txt
# con GPU NVIDIA, instalar torch con CUDA en vez del de CPU (ver pytorch.org, "Get Started"), p. ej.:
pip install torch --index-url https://download.pytorch.org/whl/cu128
python -c "import torch; print(torch.cuda.is_available())"     # debe decir True
```

**Comprobar que todo está:** `python medir_prueba.py` debe dar **160/208** con el `lector.pt` actual.

**Entrenar:**
```
# Con GPU: un proceso (va a la tarjeta). Se pueden subir los pasos sin miedo:
python herramientas/preentrenar.py --pasos-pre 60000 --pasos-fino 10000
# Sin GPU pero con muchos núcleos: más procesos (cada uno usa 2 hilos; usar ~núcleos/3):
python herramientas/preentrenar.py --procesos 8 --pasos-pre 30000 --pasos-fino 8000
# Ajuste fino habitual:
python mejorar.py --forzar --pasos 3000
```
Notas: el aviso `[c10d] The client socket has failed to connect to [...]:29517` al arrancar varios procesos es inofensivo. Si dos entrenamientos corren a la vez, darles `--puerto` distinto (solo entrenar.py).

**Traer el resultado de vuelta:** si el log dice `MODELO NUEVO ACEPTADO`, copiar `lector.pt` (y `versiones/historial.csv` y `versiones/entrenadas.txt`) al equipo de producción y llamar `POST /recargar` en el microservicio (o reiniciarlo). Los modelos guardados en GPU se abren en CPU sin cambios.

**Ideas para el equipo potente (en orden):**
1. Preentrenar más largo (60k+ pasos) y ver la línea "Fase 1 lista ... solo sintético = X/208": indica cuánto aporta el sintético por sí solo.
2. Más resolución de entrada (`ALTO`, `ANCHO` en `lector/modelo.py`, hoy 64×512) y una red más grande. **Obliga a entrenar desde cero** y a regenerar los recortes `datos/hr/` a la nueva resolución. Es lo que más promete para decimales y líneas largas "Piezas de".
3. Probar MathWriting (no comercial) como líneas reales de `-`, `=`, `.`: solo como experimento.
