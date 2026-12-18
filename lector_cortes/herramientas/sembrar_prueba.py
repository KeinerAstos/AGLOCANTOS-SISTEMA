"""Crea prueba/ con los recortes de las hojas de fotos_prueba/ y sus etiquetas transcritas a mano.
Estas hojas NUNCA se usan para entrenar: solo sirven para medir (python medir_prueba.py)."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import csv
import shutil
from pathlib import Path

import cv2

from lector import cuaderno; from lector import leer

# hoja -> {"columna.indice": texto}   (solo los renglones claros; títulos, cortados y dudosos se dejan fuera)
ET = {
 "hoja88": {"0.1": "2-187.5x14.5", "0.2": "4-202.5x13.8", "0.3": "2-204.5x14.7", "0.4": "2-205x13", "0.5": "2-205x12.5",
            "0.6": "1-58x14.5", "0.7": "1-77x13.8", "0.8": "1-78.5x13.8", "0.9": "1-78.5x14.7", "0.10": "1-76x13",
            "0.11": "1-75.5x12.5", "0.12": "1-186x11", "0.13": "2-201x11", "0.14": "1-203x11", "0.15": "2-203.5x11",
            "0.17": "2-67x8", "1.2": "2-183x57.5", "1.3": "2-198x76.5", "1.4": "2-198x78", "1.5": "2-200x78",
            "1.6": "2-200.5x75.5", "1.7": "2-200.5x75"},
 "hoja142": {"1.0": "99.5x75>1", "1.1": "97.5x75>1", "1.2": "75x35>2", "1.3": "36.5x8>1", "1.4": "96.5x10>1",
             "1.5": "185x60>2", "1.6": "60x22>2", "1.7": "22x10>1", "1.8": "168x18>2", "1.9": "50x18>6",
             "1.10": "58x8>6", "1.11": "105.5x86>1", "1.12": "86x40>2", "1.13": "35x10>2", "1.14": "105.5x38.5>1",
             "1.17": "60x45>2", "1.18": "30x20>2", "1.19": "37x25>2", "1.20": "49.5x25>2", "1.21": "37x14>2",
             "1.27": "114x62>1"},
 "hoja59": {"2.3": "51x43.3", "2.4": "75x45", "2.5": "54.3x28.9", "2.6": "25.3x45.3", "2.7": "28.5x42",
            "2.8": "75x15", "2.9": "75x9.7", "2.10": "19x58.6", "2.11": "73.5x38.5", "2.12": "56x9.2",
            "2.13": "35x10.5", "2.14": "50.5x9.7", "2.15": "40x12", "2.16": "39.5x11", "2.17": "35x10.3"},
 "hoja138": {"0.7": "2de90x32", "0.8": "2de72x32", "0.9": "2de87x32", "0.10": "12de22x32"},
 "hoja186": {"0.8": "2de72x28.3"},
}

carpeta = Path("fotos_prueba")
destino = Path("prueba")
destino.mkdir(exist_ok=True)
filas = []
for nombre, etiquetas in ET.items():
    etiquetas = dict(etiquetas)
    gris, rs = cuaderno.encontrar(leer.abrir(carpeta / f"{nombre}.jpg"))
    idx = {}
    for r in rs:
        i = idx[r["col"]] = idx.get(r["col"], -1) + 1
        clave = f"{r['col']}.{i}"
        if clave in etiquetas:
            archivo = f"{nombre}_c{r['col']}_{i:02d}.png"
            cv2.imwrite(str(destino / archivo), cuaderno.recortar_renglon(gris, r))
            filas.append([archivo, etiquetas.pop(clave)])
    assert not etiquetas, f"{nombre}: etiquetas sin recorte {etiquetas}"
with open(destino / "etiquetas.csv", "w", newline="", encoding="utf-8-sig") as f:
    csv.writer(f, delimiter=";").writerows(filas)
print(len(filas), "renglones de prueba en prueba/")
