"""Mide el modelo con las hojas de prueba (prueba/), que nunca se usan para entrenar.

  python medir_prueba.py

Muestra: precisión por renglón (sin y con reglas de formato), por hoja, y cuánto se puede confiar en la
'seguridad' del modelo: si solo aceptas sin revisar los renglones con seguridad >= X, ¿cuántos son y cuántos
están bien? Con eso se escoge el umbral para que lo aceptado automáticamente sea casi perfecto.
"""
import csv
from collections import defaultdict
from pathlib import Path

import cv2
import numpy as np
import torch

from lector import leer
from lector.decodificar import leer_renglon
from lector.modelo import ALTO, ANCHO, decodificar


def igual(a, b):
    """La coma y el punto decimal significan lo mismo (36,8 = 36.8)."""
    return a.replace(",", ".") == b.replace(",", ".")


def leer_prueba(red):
    filas = list(csv.reader(open("prueba/etiquetas.csv", encoding="utf-8-sig"), delimiter=";"))
    res = []
    for archivo, esperado in filas:
        im = cv2.imread(f"prueba/{archivo}", cv2.IMREAD_GRAYSCALE)
        if im.shape != (ALTO, ANCHO):
            im = cv2.resize(im, (ANCHO, ALTO), interpolation=cv2.INTER_CUBIC)
        with torch.no_grad():
            logits = red(torch.from_numpy(im).float().div(255)[None, None])
        libre = decodificar(logits)[0][0]
        r = leer_renglon(logits.log_softmax(2).numpy()[0])
        res.append((archivo, esperado, libre, r))
    return res


def precision(red=None):
    """(renglones de prueba, aciertos con reglas de formato) - lo que usa mejorar.py para decidir si el modelo nuevo sirve."""
    res = leer_prueba(red or leer.cargar_red())
    return len(res), sum(igual(r["texto"], e) for _, e, _, r in res)


def main():
    res = leer_prueba(leer.cargar_red())
    n = len(res)
    ok_libre = sum(igual(l, e) for _, e, l, _ in res)
    ok_reglas = sum(igual(r["texto"], e) for _, e, _, r in res)
    print(f"{n} renglones de prueba")
    print(f"  precisión sin reglas de formato : {ok_libre / n:.1%}")
    print(f"  precisión con reglas de formato : {ok_reglas / n:.1%}")
    por_hoja = defaultdict(list)
    for a, e, _, r in res:
        por_hoja[a.split("_c")[0]].append(igual(r["texto"], e))
    print("  por hoja:", {h: f"{sum(v)}/{len(v)}" for h, v in por_hoja.items()})
    print()
    print("Si solo aceptas sin revisar lo que el modelo ve seguro (seguridad = letra más dudosa):")
    print("  umbral | aceptados | de esos, bien | los demás se revisan")
    for u in (0.5, 0.7, 0.8, 0.9, 0.95, 0.99):
        acept = [(e, r) for _, e, _, r in res if r["valido"] and r["conf"] >= u]
        bien = sum(igual(r["texto"], e) for e, r in acept)
        print(f"  {u:5.2f}  | {len(acept):3d}/{n} ({len(acept) / n:4.0%}) | {bien}/{len(acept)}" +
              (f" ({bien / len(acept):.0%})" if acept else "") + f"      | {n - len(acept)} a revisar")
    print()
    print("Errores:")
    for a, e, l, r in res:
        if not igual(r["texto"], e):
            print(f"  {a}: dice '{r['texto']}' (seguridad {r['conf']:.2f}), debía decir '{e}'")


if __name__ == "__main__":
    main()
