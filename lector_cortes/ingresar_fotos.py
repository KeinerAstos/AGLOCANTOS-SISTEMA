"""Mete fotos nuevas al proyecto: descomprime (si es .zip), quita duplicados exactos y las renombra
hojaNN.jpg continuando la numeración de fotos/.  Guarda los nombres originales en fotos_nombres_originales.csv.

  python ingresar_fotos.py "C:/ruta/archivo.zip"
  python ingresar_fotos.py "C:/ruta/carpeta_con_fotos"
"""
import csv, hashlib, re, shutil, sys, tempfile, zipfile
from pathlib import Path

import cv2
import numpy as np

EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}  # lo demás que traiga el zip se ignora


def huella(ruta):
    """Huella visual de 64 bits: dos fotos de la misma hoja (aunque estén recomprimidas) dan huellas casi iguales."""
    im = cv2.imdecode(np.fromfile(str(ruta), np.uint8), cv2.IMREAD_GRAYSCALE)
    if im is None:
        return None
    p = cv2.resize(im, (9, 8), interpolation=cv2.INTER_AREA).astype(np.int16)
    return (p[:, 1:] > p[:, :-1]).ravel()


def main(origen):
    origen = Path(origen)
    tmp = None
    if origen.suffix.lower() == ".zip":
        tmp = Path(tempfile.mkdtemp(prefix="fotos_zip_"))
        with zipfile.ZipFile(origen) as z:
            for m in z.namelist():                      # nada de rutas que se salgan de la carpeta
                if Path(m).is_absolute() or ".." in Path(m).parts:
                    raise SystemExit(f"El zip trae una ruta sospechosa: {m}")
            z.extractall(tmp)
        origen = tmp
    carpeta, dup = Path("fotos"), Path("fotos_duplicadas")
    carpeta.mkdir(exist_ok=True)
    dup.mkdir(exist_ok=True)
    md5 = lambda p: hashlib.md5(p.read_bytes()).hexdigest()
    vistas = {md5(p): p.name for p in carpeta.glob("hoja*.jpg")}
    huellas = [(p.name, huella(p)) for p in carpeta.glob("hoja*.jpg")]
    nuevas = [p for p in origen.rglob("*") if p.is_file() and p.suffix.lower() in EXT]

    def clave(p):
        m = re.match(r"(.*?)(?: \((\d+)\))?\.\w+$", p.name)
        return (m.group(1), int(m.group(2) or 0))
    nuevas.sort(key=clave)
    n = max([int(re.findall(r"\d+", p.stem)[0]) for p in carpeta.glob("hoja*.jpg")] or [0])
    filas, repetidas = [], 0
    for p in nuevas:
        h = md5(p)
        if h in vistas:
            shutil.copy(p, dup / p.name)
            filas.append([p.name, "DUPLICADA de " + vistas[h]])
            repetidas += 1
            continue
        hu = huella(p)
        parecida = None
        if hu is not None:
            for nombre, h2 in huellas:
                if h2 is not None and int((hu != h2).sum()) <= 4:        # casi idéntica a otra ya cargada
                    parecida = nombre
                    break
        if parecida:
            shutil.copy(p, dup / ("PARECIDA_" + p.name))
            filas.append([p.name, "PARECIDA a " + parecida + " (revisar a mano)"])
            repetidas += 1
            continue
        n += 1
        nuevo = f"hoja{n:02d}.jpg"
        huellas.append((nuevo, hu))
        shutil.copy(p, carpeta / nuevo)
        vistas[h] = nuevo
        filas.append([p.name, nuevo])
    nuevo_csv = not Path("fotos_nombres_originales.csv").exists()
    with open("fotos_nombres_originales.csv", "a", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        if nuevo_csv:
            w.writerow(["original", "nuevo"])
        w.writerows(filas)
    if tmp:
        shutil.rmtree(tmp, ignore_errors=True)
    print(f"{len(filas) - repetidas} fotos nuevas, {repetidas} repetidas o parecidas (copiadas a fotos_duplicadas/). "
          f"Total en fotos/: {len(list(carpeta.glob('hoja*.jpg')))}")


if __name__ == "__main__":
    main(sys.argv[1])
