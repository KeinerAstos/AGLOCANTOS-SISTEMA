"""Genera datos/<renglón>_ctx.png: una vista amplia de cada renglón (para ver en revisar.py lo que el recorte no muestra).
Se llama sola desde revisar.py; también: python contexto.py"""
import re
from collections import OrderedDict
from pathlib import Path

import cv2

from lector import cuaderno
from lector import leer
from lector import orientacion

CARPETAS_FOTOS = ("fotos", "fotos_prueba")


def _foto(nombre):
    for c in CARPETAS_FOTOS:
        for p in Path(c).glob(nombre + ".*"):
            return p
    return None


_RED = []


def _red():
    if not _RED:
        _RED.append(leer.cargar_red())
    return _RED[0]


def generar(archivos, datos="datos"):
    """archivos: nombres de recortes (hoja12_c0_03.png). Devuelve cuántos contextos creó."""
    datos = Path(datos)
    por_hoja = {}
    for a in archivos:
        m = re.match(r"(.+)_c(\d+)_(\d+)\.png$", a)
        if m and not (datos / a.replace(".png", "_ctx.png")).exists():
            por_hoja.setdefault(m.group(1), []).append((a, int(m.group(2)), int(m.group(3))))
    creados = 0
    for n, (hoja, items) in enumerate(sorted(por_hoja.items()), 1):
        foto = _foto(hoja)
        img = leer.abrir(foto) if foto else None
        if img is not None:
            img = orientacion.girar(img, orientacion.manuales().get(hoja, 0))
        if img is None:
            continue
        print(f"  contexto {n}/{len(por_hoja)}: {hoja}", flush=True)
        try:
            gris, renglones = cuaderno.encontrar(img, leer.lee_una_medida(_red()), hoja in leer.hojas_piezas())
        except Exception:
            continue
        orden = {}
        for r in renglones:
            orden.setdefault(r["col"], []).append(r)
        for a, c, i in items:
            if c in orden and i < len(orden[c]):
                cv2.imwrite(str(datos / a.replace(".png", "_ctx.png")), cuaderno.recortar_contexto(gris, orden[c][i]))
                creados += 1
    return creados


if __name__ == "__main__":
    import csv
    filas = csv.reader(open("datos/etiquetas.csv", encoding="utf-8-sig"), delimiter=";")
    print(generar([f[0] for f in filas if f]), "contextos creados")
