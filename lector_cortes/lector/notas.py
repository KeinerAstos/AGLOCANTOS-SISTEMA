"""Lee texto manuscrito (notas como 'Piso', 'Closet 1', 'entregue') con un modelo de reconocimiento de texto.

Usa TrOCR (recursos/trocr_small/, ver LEEME.txt). Si no está instalado (librería 'transformers' y la carpeta del
modelo), leer_texto devuelve None y las notas quedan como imagen para escribirlas en revisar.py (tecla n).

TrOCR se entrenó con inglés y se equivoca mucho con palabras en español. Por eso:
  1) se le da la nota limpia: tinta oscura sobre fondo blanco, sin cuadrícula y recortada ajustada;
  2) cada palabra leída se corrige con un vocabulario: palabras de carpintería (abajo) + todas las palabras
     que tú ya hayas corregido en datos/notas.csv. Mientras más notas corrijas, mejor corrige.
"""
import csv
import difflib
import re
from pathlib import Path

import cv2
import numpy as np

from lector import recortar

ACTIVO = True          # lote.py lo apaga salvo que se pida --notas (leer notas tarda ~2 s cada una)
_MODELO = {}
RUTA = Path(__file__).resolve().parent.parent / "recursos" / "trocr_small"
NOTAS_CSV = Path("datos") / "notas.csv"

PALABRAS_BASE = """puerta puertas fondo fondos closet cajon cajones cajonera cajoneras bisagra bisagras tornillo tornillos
tapa tapas tapatornillos piso entrega entregue entregar canto cantos contorno mueble bajo baja alto alta repisa repisas
estante estantes espaldar espaldares lateral laterales tablero tableros tablecortes blanco caramelo madecanto pegante
niveles nivel plato platillero espaldares cocina baño bano cuarto sala comedor escritorio gabinete gaveta gavetas
tapa cierre lento semi porche riel rieles manija manijas jalador jaladores division divisiones entrepaño entrepaños
nota notas pares par juegos juego unidades unidad cm mm sin con de del la el los las y para por""".split()


def disponible():
    if "ok" not in _MODELO:
        try:
            if not (RUTA / "pytorch_model.bin").exists() and not (RUTA / "model.safetensors").exists():
                raise FileNotFoundError(RUTA)
            from transformers import TrOCRProcessor, VisionEncoderDecoderModel
            _MODELO["proc"] = TrOCRProcessor.from_pretrained(str(RUTA))
            _MODELO["red"] = VisionEncoderDecoderModel.from_pretrained(str(RUTA)).eval()
            _MODELO["ok"] = True
        except Exception:
            _MODELO["ok"] = False
    return _MODELO["ok"]


def _limpiar(gris, margen=14):
    """Nota en tinta oscura sobre fondo blanco, sin cuadrícula y recortada a la escritura."""
    if gris.ndim == 3:
        gris = cv2.cvtColor(gris, cv2.COLOR_BGR2GRAY)
    fondo = cv2.medianBlur(gris, 21)
    dif = cv2.subtract(fondo, gris)
    dif = recortar.suprimir_tenue(cv2.convertScaleAbs(dif, alpha=255 / max(float(np.percentile(dif, 99)), 25.0)))
    ys, xs = np.nonzero(dif > 60)
    if len(xs) == 0:
        return None
    x0, x1 = max(0, xs.min() - margen), xs.max() + margen
    y0, y1 = max(0, ys.min() - margen), ys.max() + margen
    return cv2.copyMakeBorder(255 - dif[y0:y1, x0:x1], 6, 6, 6, 6, cv2.BORDER_CONSTANT, value=255)


def _vocabulario():
    palabras = set(PALABRAS_BASE)
    if NOTAS_CSV.exists():
        with open(NOTAS_CSV, encoding="utf-8-sig") as f:
            for fila in csv.reader(f, delimiter=";"):
                if len(fila) >= 2:
                    palabras.update(w.lower() for w in re.findall(r"[a-záéíóúüñ]+", fila[1].lower()))
    return sorted(palabras)


def corregir(texto):
    """Cambia cada palabra leída por la más parecida del vocabulario, si se parece lo suficiente."""
    vocab = _vocabulario()
    salida = []
    for tok in re.findall(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+|\d+(?:[.,]\d+)?", texto):
        if tok[0].isdigit():
            salida.append(tok)
            continue
        cerca = difflib.get_close_matches(tok.lower(), vocab, n=1, cutoff=.72)
        palabra = cerca[0] if cerca else tok
        salida.append(palabra.capitalize() if tok[0].isupper() else palabra)
    return " ".join(salida)


def leer_texto(gris):
    """gris: imagen en gris del trozo con la nota. Devuelve el texto, o None si no hay modelo de texto."""
    if not ACTIVO or not disponible():
        return None
    import torch
    from PIL import Image
    limpia = _limpiar(gris)
    if limpia is None:
        return ""
    img = Image.fromarray(cv2.cvtColor(limpia, cv2.COLOR_GRAY2RGB))
    with torch.no_grad():
        x = _MODELO["proc"](images=img, return_tensors="pt").pixel_values
        ids = _MODELO["red"].generate(x, max_new_tokens=24)
    return corregir(_MODELO["proc"].batch_decode(ids, skip_special_tokens=True)[0])
