"""Microservicio HTTP del lector de cortes.

  uvicorn servicio.app:app --host 0.0.0.0 --port 8000        (desde la carpeta del proyecto)
  documentación interactiva: http://localhost:8000/docs

Variables de entorno (opcionales):
  LECTOR_CLAVE      si existe, cada petición debe traer la cabecera  X-API-Key: <clave>
  LECTOR_ORIGENES   dominios de la página web permitidos (CORS), separados por coma; por defecto "*"

Flujo de la página web:
  1. POST /leer (foto)            -> id del trabajo + lista de renglones (cortes, notas, fondos) con confianza y su recorte
  2. GET  /recorte/{id}/{archivo} -> la imagen de cada renglón, para mostrarla junto al texto leído
  3. la persona corrige lo que está mal en la página
  4. POST /correcciones/{id}      -> guarda las correcciones en cola_produccion/ (de ahí aprende el modelo con
                                     python herramientas/importar_produccion.py y python mejorar.py)
"""
import json
import os
import shutil
import threading
import time
import uuid
from pathlib import Path
from typing import List, Optional

import cv2
import numpy as np
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import Image, ImageOps
from pydantic import BaseModel

from lector import leer, listado, orientacion

RAIZ = Path(__file__).resolve().parent.parent
TRABAJOS = RAIZ / "servicio" / "trabajos"
COLA = RAIZ / "cola_produccion"
MAX_BYTES = 25 * 1024 * 1024
VIDA_TRABAJOS_H = 48

app = FastAPI(title="Lector de cortes", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=os.environ.get("LECTOR_ORIGENES", "*").split(","),
                   allow_methods=["*"], allow_headers=["*"])
_candado = threading.Lock()            # la red se usa de a una foto
_estado = {"red": None, "cargada": 0.0}


def clave(x_api_key: Optional[str] = Header(default=None)):
    esperada = os.environ.get("LECTOR_CLAVE")
    if esperada and x_api_key != esperada:
        raise HTTPException(401, "Clave inválida")


def _red():
    if _estado["red"] is None:
        _estado["red"] = leer.cargar_red()
        _estado["cargada"] = time.time()
    return _estado["red"]


@app.on_event("startup")
def arrancar():
    TRABAJOS.mkdir(parents=True, exist_ok=True)
    COLA.mkdir(exist_ok=True)
    limite = time.time() - VIDA_TRABAJOS_H * 3600
    for d in TRABAJOS.iterdir():                           # borra trabajos viejos que nadie corrigió
        if d.is_dir() and d.stat().st_mtime < limite:
            shutil.rmtree(d, ignore_errors=True)
    _red()


class Fila(BaseModel):
    indice: int
    tipo: str                         # "corte" | "nota" | "fondos"
    cantidad: str = ""
    largo: str = ""
    ancho: str = ""
    cantos: List[int] = [0, 0, 0, 0]  # largo1, largo2, ancho1, ancho2
    nota: str = ""
    revisar: str = ""                 # por qué conviene mirarla ("poca confianza", "sin cantidad", ...)
    prob_medida: float = 1.0          # qué tan seguro está el filtro de que es una medida y no texto
    confianza: float = 1.0            # seguridad del lector en el renglón (>= 0.95 acierta ~98 % en la prueba)
    recorte: str = ""                 # archivo para pedir en /recorte/{id}/{archivo} (lo que ve el modelo, en gris)
    color: str = ""                   # el mismo renglón a color, como se ve en la foto (para mostrarlo a la persona)


class Lectura(BaseModel):
    id: str
    filas: List[Fila]
    resumen: dict


class Correcciones(BaseModel):
    filas: List[Fila]


_TIPOS = {"cortes": "corte", "fondos": "fondos", "nota": "nota"}


def _a_fila(i, f):
    return Fila(indice=i, tipo=_TIPOS.get(f[1], "nota"), cantidad=f[2], largo=str(f[3]).replace(",", "."),
                ancho=str(f[4]).replace(",", "."), cantos=[int(v) for v in f[5:9]], nota=f[9], revisar=f[10],
                prob_medida=float(f[12]) if len(f) > 12 else 1.0, confianza=float(f[13]) if len(f) > 13 else 1.0, recorte=f[11])


def _abrir(datos: bytes):
    if len(datos) > MAX_BYTES:
        raise HTTPException(413, "La imagen pesa más de 25 MB")
    try:
        import io
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(datos))).convert("RGB")
    except Exception:
        raise HTTPException(400, "No se pudo leer la imagen")
    return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)


@app.get("/salud")
def salud():
    m = RAIZ / "lector.pt"
    return {"estado": "ok", "modelo": time.strftime("%Y-%m-%d %H:%M", time.localtime(m.stat().st_mtime)),
            "filtro_texto": (RAIZ / "filtro_texto.joblib").exists(), "trabajos": len(list(TRABAJOS.iterdir()))}


@app.post("/leer", response_model=Lectura, dependencies=[Depends(clave)])
def leer_foto(foto: UploadFile = File(...), rotacion: int = Form(0)):
    """rotacion: grados a girar la foto para que quede derecha (0, 90, 180, 270)."""
    if rotacion not in (0, 90, 180, 270):
        raise HTTPException(400, "rotacion debe ser 0, 90, 180 o 270")
    img = _abrir(foto.file.read())
    if rotacion:
        img = orientacion.girar(img, rotacion)
    trabajo = uuid.uuid4().hex[:12]
    carpeta = TRABAJOS / trabajo
    datos = carpeta / "datos"
    nombre = f"prod{trabajo[:8]}"
    datos.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(datos / "foto.jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 88])     # queda con las correcciones, para revisar después
    with _candado:
        try:
            filas = leer.procesar(img, None, _red(), nombre, datos, color=True)
        except Exception as e:
            shutil.rmtree(carpeta, ignore_errors=True)
            raise HTTPException(422, f"No se pudo leer la hoja: {e}")
    if (datos / "etiquetas.csv").exists():      # copia intacta: cada vez que se guardan correcciones se parte de aquí
        shutil.copy(datos / "etiquetas.csv", carpeta / "etiquetas_lector.csv")
    (carpeta / "original.json").write_text(json.dumps([list(map(str, f[:12])) + [str(f[12]) if len(f) > 12 else "1", str(f[13]) if len(f) > 13 else "1"] for f in filas]),
                                           encoding="utf-8")
    salida = [_a_fila(i, f) for i, f in enumerate(filas)]
    for s in salida:
        c = s.recorte[:-4] + "_color.jpg" if s.recorte.endswith(".png") else ""
        s.color = c if c and (datos / c).exists() else ""
    resumen = {"renglones": len(salida), "cortes": sum(f.tipo == "corte" for f in salida),
               "notas": sum(f.tipo == "nota" for f in salida), "para_revisar": sum(bool(f.revisar) and f.tipo == "corte" for f in salida),
               "seguras": sum(f.tipo == "corte" and f.confianza >= 0.95 for f in salida)}
    return Lectura(id=trabajo, filas=salida, resumen=resumen)


def _carpeta(trabajo):
    if not trabajo.isalnum():
        raise HTTPException(400, "id inválido")
    c = TRABAJOS / trabajo
    if not c.exists():
        raise HTTPException(404, "Trabajo no encontrado (¿caducó?)")
    return c


@app.get("/recorte/{trabajo}/{archivo}", dependencies=[Depends(clave)])
def recorte(trabajo: str, archivo: str):
    ruta = _carpeta(trabajo) / "datos" / Path(archivo).name
    if not ruta.exists():
        raise HTTPException(404, "Recorte no encontrado")
    return FileResponse(ruta, media_type="image/jpeg" if ruta.suffix.lower() == ".jpg" else "image/png")


@app.post("/correcciones/{trabajo}", dependencies=[Depends(clave)])
def correcciones(trabajo: str, cuerpo: Correcciones):
    """Recibe la lista completa de renglones como quedó tras la revisión de la persona.
    Lo que cambió pasa a ser un ejemplo verificado; lo que marcó como nota (no es medida) enseña al filtro de texto."""
    carpeta = _carpeta(trabajo)
    original = json.loads((carpeta / "original.json").read_text(encoding="utf-8"))
    datos = carpeta / "datos"
    nuevas, es_texto = [], []
    for f in cuerpo.filas:
        if not 0 <= f.indice < len(original):
            raise HTTPException(400, f"indice fuera de rango: {f.indice}")
        o = original[f.indice]
        seccion = {"corte": "cortes", "fondos": "fondos", "nota": "nota"}.get(f.tipo)
        if seccion is None:
            raise HTTPException(400, f"tipo inválido: {f.tipo}")
        if len(f.cantos) != 4:
            raise HTTPException(400, "cantos debe tener 4 valores")
        clave_orig = f"{o[11][:-4]}~{o[2]}/{o[3]}/{o[4]}"
        nuevas.append([o[0], seccion, f.cantidad, f.largo.replace(".", ","), f.ancho.replace(".", ","), *f.cantos, f.nota, f.revisar, clave_orig])
        if o[1] == "cortes" and f.tipo == "nota":
            es_texto.append(o[11])
    (carpeta / "corregido.json").write_text(cuerpo.model_dump_json(), encoding="utf-8")
    # se puede guardar varias veces: siempre se parte de lo que leyó el modelo, así una corrección que se deshace no queda
    if (carpeta / "etiquetas_lector.csv").exists():
        shutil.copy(carpeta / "etiquetas_lector.csv", datos / "etiquetas.csv")
    for viejo in ("revisadas.txt", "descartadas.txt"):
        (datos / viejo).unlink(missing_ok=True)
    with _candado:
        aprendidas = listado.enseñar(nuevas, datos=str(datos))
    if es_texto:
        (datos / "descartadas.txt").write_text("\n".join(es_texto) + "\n", encoding="utf-8")
    destino = COLA / trabajo
    if destino.exists():
        shutil.rmtree(destino)
    if aprendidas or es_texto:
        shutil.copytree(datos, destino, ignore=shutil.ignore_patterns("*_ctx.png"))
        (destino / "guardado.txt").write_text(time.strftime("%Y-%m-%d %H:%M:%S"), encoding="utf-8")
    return {"aprendidas": aprendidas, "marcadas_como_texto": len(es_texto), "guardado": bool(aprendidas or es_texto)}


@app.post("/recargar", dependencies=[Depends(clave)])
def recargar():
    """Vuelve a cargar lector.pt (después de que mejorar.py acepte un modelo nuevo)."""
    with _candado:
        _estado["red"] = None
        _red()
    return {"recargado": True}


@app.get("/exportar/{trabajo}", dependencies=[Depends(clave)])
def exportar(trabajo: str, unidad: str = "cm", tipo_canto: str = "FLEXIBLE", veta: str = "LIBRE", solo_completas: bool = False):
    """Piezas en el formato del módulo de producción de AGLOCANTOS (POST /produccion/despieces, campo `piezas`).
    unidad: unidad de las medidas escritas en la hoja ("cm" o "mm"); el sistema de producción usa milímetros.
    tipo_canto: RIGIDO o FLEXIBLE (lo que dice el encabezado de la hoja); los cantos dibujados (0/1) pasan a ese tipo.
    Usa las correcciones de la persona si ya las envió; si no, la lectura del modelo."""
    carpeta = _carpeta(trabajo)
    tipo_canto = tipo_canto.upper()
    if tipo_canto not in ("RIGIDO", "FLEXIBLE"):
        raise HTTPException(400, "tipo_canto debe ser RIGIDO o FLEXIBLE")
    if unidad not in ("cm", "mm"):
        raise HTTPException(400, "unidad debe ser cm o mm")
    f = 10.0 if unidad == "cm" else 1.0
    corregido = carpeta / "corregido.json"
    if corregido.exists():
        filas = [Fila(**x) for x in json.loads(corregido.read_text(encoding="utf-8"))["filas"]]
    else:
        original = json.loads((carpeta / "original.json").read_text(encoding="utf-8"))
        filas = [_a_fila(i, o) for i, o in enumerate(original)]
    piezas, omitidas = [], []
    for fila in filas:
        if fila.tipo != "corte":
            continue
        try:
            largo, ancho = float(fila.largo.replace(",", ".")), float(fila.ancho.replace(",", "."))
            cantidad = int(float(fila.cantidad)) if fila.cantidad else 0
        except ValueError:
            omitidas.append({"indice": fila.indice, "motivo": "medida incompleta"})
            continue
        if cantidad <= 0 and solo_completas:
            omitidas.append({"indice": fila.indice, "motivo": "sin cantidad"})
            continue
        c = ["NINGUNO", tipo_canto]
        piezas.append({"codigo_pieza": str(len(piezas) + 1), "descripcion": fila.nota or f"Pieza {len(piezas) + 1}",
                       "largo_mm": round(largo * f, 1), "ancho_mm": round(ancho * f, 1), "cantidad": cantidad or 1,
                       "veta": veta.upper(), "rotar": False,          # girar se decide a mano en el optimizador
                       "canto_largo_1": c[fila.cantos[0]], "canto_largo_2": c[fila.cantos[1]],
                       "canto_ancho_1": c[fila.cantos[2]], "canto_ancho_2": c[fila.cantos[3]],
                       "revisar": fila.revisar or ("sin cantidad" if not fila.cantidad else "")})
    return {"piezas": piezas, "omitidas": omitidas, "unidad_origen": unidad}
