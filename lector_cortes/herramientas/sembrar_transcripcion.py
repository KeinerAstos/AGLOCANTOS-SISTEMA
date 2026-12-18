"""Crea datos/ con los recortes de las fotos de fotos/ y las etiquetas que transcribió Claude a mano.

Solo se guardan los renglones transcritos (los títulos, notas y recortes malos se dejan fuera).
Se marcan como revisados para poder entrenar de inmediato; conviene repasarlos con
    python revisar.py --repasar
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import csv
from pathlib import Path

import cv2

from lector import cuaderno; from lector import leer

# foto -> {"columna.indice": texto}
ET = {
 "hoja01": {"0.1": "66.5x39.3=2", "0.2": "66.5x46=1", "0.3": "66.5x28=1", "0.4": "52.5x31=2", "0.5": "35.7x47.5=2",
            "0.7": "78x130=1", "0.8": "204x36.5=1", "0.9": "78x32=1", "1.1": "73x40.1=2", "1.2": "73x30.5=1",
            "1.3": "73x32=1", "1.4": "129x32=1", "1.6": "65x127=1", "1.7": "65x94.5=1", "1.8": "45x45=3"},
 "hoja02": {"0.1": "2=201.5x14", "0.2": "2=2.00x10", "0.3": "1=59x14", "0.4": "1=56x10", "0.5": "2=192x13.5",
            "0.6": "2=190.5x9.5", "0.7": "1=63x13.5", "0.8": "1=60x9.5", "0.9": "2=112x25", "0.10": "2=57x25",
            "0.11": "1=105x20", "0.12": "2=55.5x53.5", "1.0": "fondos", "1.1": "2=2.00x63", "1.2": "2=1.95x63"},
 "hoja03": {"0.0": "1=154x57", "0.1": "4=77x57", "0.4": "2=46x10", "0.5": "2=46x25", "0.6": "2=46x17", "0.7": "3=24x9",
            "0.8": "2=24x24", "0.9": "2=24x16", "0.10": "1=32x8", "0.12": "1=151x8", "0.13": "1=151x13",
            "0.14": "1=29.5x13", "0.16": "1=155.5x29", "0.17": "1=57x31", "0.18": "1=65x29", "0.19": "3=54x29",
            "0.20": "1=95x31", "0.22": "1=8x31", "0.23": "1=23x29.5", "0.24": "1=12.5x29",
            "1.3": "2=72.5x30.5", "1.4": "1=32x30.5", "1.5": "1=37.5x30.5", "1.6": "2=44x33.2", "1.7": "1=58x31",
            "1.8": "2=58x29", "1.12": "1=78.5x65", "1.14": "1=156x56.5", "1.15": "1=78.5x67", "1.16": "3=46x27"},
 "hoja04": {"0.1": "130x57=1", "0.2": "31.5x57=1", "0.3": "71.5x57=6", "0.4": "78x20=1", "0.5": "80x51=1",
            "0.6": "28.5x51=1", "0.7": "40.5x26=2", "0.8": "40.5x16=2", "0.9": "40.5x9=2", "0.11": "202x60.5=2",
            "0.12": "33x60.5=2", "0.13": "30x60.5=2", "0.14": "30x58=4", "0.15": "63x31=1", "0.16": "60.5x20=1",
            "0.17": "205x7=1", "1.1": "127x10=1", "1.2": "12x127=1", "1.3": "28.5x10=1", "1.4": "12x28.5=1",
            "1.5": "10x45.5=1", "1.6": "45x27=2", "1.7": "45x17=2", "1.8": "45x10=2", "1.9": "92.5x31=1",
            "1.10": "34x31=1", "1.11": "131.5x31=2", "1.12": "127x31=1", "1.13": "63x29.2=7", "1.14": "45.5x23=1",
            "1.15": "244x8=4"},
 "hoja05": {"0.1": "1=186x57.5", "0.2": "4=79.5x57.5", "0.3": "2=183x11", "0.4": "2=71x6", "0.5": "1=58x10",
            "0.6": "3=60x12", "0.7": "1=193x30", "0.8": "1=131x30", "0.9": "4=70x30", "0.10": "2=70x6",
            "0.11": "1=64x27", "0.12": "2=60.5x30", "0.13": "1=60.5x50", "0.14": "1=45x37.5", "0.15": "2=79.5x37.5",
            "0.16": "1=40.5x35", "0.17": "2=40.5x11", "0.18": "2=50x24", "0.19": "2=50x12", "0.20": "2=50x10",
            "0.21": "2=56x22", "0.22": "2=56x10", "0.23": "2=56x8", "1.1": "1=207x18.5", "1.2": "1=207x22",
            "1.3": "1=207x41.5", "1.4": "2=63x36", "1.5": "2=209x25.8", "1.6": "2=49.5x32", "1.8": "1=186x81",
            "1.9": "1=193x73", "1.10": "3=58x50"},
}

datos = Path("datos")
datos.mkdir(exist_ok=True)
filas = []
for nombre, etiquetas in ET.items():
    img = leer.abrir(Path("fotos") / f"{nombre}.jpg")
    contador = {}
    gris, renglones = cuaderno.encontrar(img)
    for r in renglones:
        i = contador[r["col"]] = contador.get(r["col"], -1) + 1
        clave = f"{r['col']}.{i}"
        if clave in etiquetas:
            archivo = f"{nombre}_c{r['col']}_{i:02d}.png"
            cv2.imwrite(str(datos / archivo), cuaderno.recortar_renglon(gris, r))
            filas.append([archivo, etiquetas[clave]])
            etiquetas.pop(clave)
    assert not etiquetas, f"{nombre}: etiquetas sin recorte {etiquetas}"
with open(datos / "etiquetas.csv", "w", newline="", encoding="utf-8-sig") as f:
    csv.writer(f, delimiter=";").writerows(filas)
(datos / "revisadas.txt").write_text("\n".join(a for a, _ in filas), encoding="utf-8")
print(len(filas), "renglones transcritos guardados en datos/")
