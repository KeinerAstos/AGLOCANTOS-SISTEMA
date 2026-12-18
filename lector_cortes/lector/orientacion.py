"""Orientación de las fotos: cuántos grados girar una hoja para que quede derecha.

  - Manual: python orientacion.py hoja12 90     (90 = girar a la derecha, 180 = al revés, 270 = a la izquierda, 0 = no girar)
            Se guarda en rotaciones.csv y vale para siempre (lote.py y revisar.py). Luego: python lote.py fotos --rehacer
            (solo esa hoja: python orientacion.py hoja12 90 --rehacer)
  - Automática: si la hoja se lee mal así como está, lote.py prueba los 4 giros y se queda con el que da más renglones legibles.
"""
import csv
import sys
from pathlib import Path

import cv2
import numpy as np
import torch

from lector import cuaderno
from lector.decodificar import leer_renglon

ARCHIVO = Path("rotaciones.csv")
GIROS = {0: None, 90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180, 270: cv2.ROTATE_90_COUNTERCLOCKWISE}


def manuales():
    if not ARCHIVO.exists():
        return {}
    with open(ARCHIVO, encoding="utf-8-sig") as f:
        return {r[0]: int(r[1]) for r in csv.reader(f, delimiter=";") if len(r) >= 2}


def guardar_manual(hoja, grados):
    d = manuales()
    d[hoja] = grados
    with open(ARCHIVO, "w", newline="", encoding="utf-8-sig") as f:
        csv.writer(f, delimiter=";").writerows(sorted(d.items()))


def girar(img, grados):
    codigo = GIROS.get(grados % 360)
    return img if codigo is None else cv2.rotate(img, codigo)


def _puntaje(img, red):
    """Cuántos renglones se leen como medida válida con buena seguridad (más = mejor orientada)."""
    try:
        _, rs, recs = cuaderno.leer_hoja(img)
    except Exception:
        return 0.0
    if not recs:
        return 0.0
    x = torch.from_numpy(np.stack(recs)).float().div(255).unsqueeze(1)
    with torch.no_grad():
        lp = red(x).log_softmax(2).numpy()
    total = 0.0
    for l in lp:
        r = leer_renglon(l)
        if r["valido"] and r["gap"] < 6.0:
            total += r["conf"]
    return total


def orientar(img, red, hoja):
    """Devuelve (imagen girada, grados). Primero lo manual; si no, prueba los giros solo cuando la hoja se lee mal."""
    m = manuales()
    if hoja in m:
        return girar(img, m[hoja]), m[hoja]
    p0 = _puntaje(img, red)
    if p0 >= 6:                                   # ya se lee bien: no se toca
        return img, 0
    mejor, g_mejor, imagen = p0, 0, img
    for g in (90, 180, 270):
        im = girar(img, g)
        p = _puntaje(im, red)
        if p > mejor:
            mejor, g_mejor, imagen = p, g, im
    if g_mejor and mejor >= max(3.0, 2 * p0):      # solo se gira si la mejora es clara
        return imagen, g_mejor
    return img, 0


if __name__ == "__main__":
    if len(sys.argv) < 3 or not sys.argv[2].lstrip("-").isdigit():
        raise SystemExit(__doc__)
    hoja, grados = Path(sys.argv[1]).stem, int(sys.argv[2]) % 360
    if grados not in GIROS:
        raise SystemExit("Los grados deben ser 0, 90, 180 o 270")
    guardar_manual(hoja, grados)
    print(f"{hoja}: se girará {grados}° (rotaciones.csv).")
    if "--rehacer" in sys.argv:
        import subprocess
        # borra el resultado de esa hoja para que lote.py la vuelva a leer
        Path(f"salida/{hoja}.csv").unlink(missing_ok=True)
        print("Resultado anterior borrado. Ahora: python lote.py fotos   (solo repite esa hoja)")
