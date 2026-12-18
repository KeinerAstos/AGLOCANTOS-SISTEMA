"""Agrupa los dígitos de QMNIST por escritor para el sintético (renglones con la letra de una sola persona).

Entrada:  recursos/descargas/qmnist/qmnist-{train,test}-{images-idx3-ubyte,labels-idx2-int}.gz
          (https://github.com/facebookresearch/qmnist, dígitos de NIST SD19 con el id del escritor)
Salida:   recursos/qmnist_escritores.pkl  ->  {escritor: {"0": [img, ...], ..., "9": [...]}}
          Solo escritores con al menos MIN_CLASES dígitos distintos. Cada imagen va recortada a su caja.

Uso:  python herramientas/preparar_qmnist.py
"""
import gzip
import pickle
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parent.parent
ORIGEN = RAIZ / "recursos" / "descargas" / "qmnist"
DESTINO = RAIZ / "recursos" / "qmnist_escritores.pkl"
MIN_CLASES = 8


def leer_idx(ruta):
    with gzip.open(ruta, "rb") as f:
        datos = f.read()
    tipo, ndim = datos[2], datos[3]
    dims = np.frombuffer(datos, ">i4", ndim, 4)
    dt = {0x08: np.uint8, 0x0C: ">i4"}[tipo]
    return np.frombuffer(datos, dt, offset=4 + 4 * ndim).reshape(dims)


def main():
    escritores = {}
    for parte in ("train", "test"):
        imgs = leer_idx(ORIGEN / f"qmnist-{parte}-images-idx3-ubyte.gz")
        etq = leer_idx(ORIGEN / f"qmnist-{parte}-labels-idx2-int.gz")
        # columnas: dígito, serie HSF, id del escritor, ... (ver README de QMNIST)
        for im, (digito, serie, escritor) in zip(imgs, etq[:, :3]):
            ys, xs = np.nonzero(im > 40)
            if len(ys) < 10:
                continue
            caja = np.ascontiguousarray(im[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
            clave = f"{int(serie)}-{int(escritor)}"
            escritores.setdefault(clave, {}).setdefault(str(int(digito)), []).append(caja)
        print(f"{parte}: {len(imgs)} dígitos")

    buenos = {k: v for k, v in escritores.items() if len(v) >= MIN_CLASES}
    n = sum(len(l) for v in buenos.values() for l in v.values())
    print(f"escritores: {len(escritores)} -> {len(buenos)} con >= {MIN_CLASES} dígitos distintos ({n} imágenes)")
    tmp = DESTINO.with_suffix(".tmp")
    with open(tmp, "wb") as f:
        pickle.dump(buenos, f, protocol=4)
    tmp.replace(DESTINO)
    print(f"guardado {DESTINO} ({DESTINO.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
