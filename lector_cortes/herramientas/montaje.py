"""Genera hojas de contacto con todos los recortes numerados, para transcribirlos de un vistazo.

  python montaje.py fotos/        -> montajes/<foto>_<n>.jpg
Cada recorte lleva su id (columna.indice), igual que su archivo en datos/.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import sys
from pathlib import Path

import cv2
import numpy as np

from lector import cuaderno; from lector import leer

POR_PAGINA = 16


def main(carpeta, salida="montajes"):
    Path(salida).mkdir(exist_ok=True)
    for foto in sorted(Path(carpeta).glob("*.jp*g")) + sorted(Path(carpeta).glob("*.png")):
        gris, renglones = cuaderno.encontrar(leer.abrir(foto))
        idx, tiles = {}, []
        for r in renglones:
            i = idx[r["col"]] = idx.get(r["col"], -1) + 1
            rec = cuaderno.recortar_renglon(gris, r, crudo=True)
            rec = cv2.resize(rec, (640, int(640 * rec.shape[0] / rec.shape[1])))
            rec = cv2.normalize(rec, None, 0, 255, cv2.NORM_MINMAX)
            tile = np.full((rec.shape[0] + 26, 700), 255, np.uint8)
            tile[26:, 60:] = rec[:, :640]
            cv2.putText(tile, f"{r['col']}.{i}", (2, 60), cv2.FONT_HERSHEY_SIMPLEX, .7, 0, 2)
            cv2.rectangle(tile, (0, 0), (699, tile.shape[0] - 1), 120, 1)
            tiles.append(tile)
        for p in range(0, len(tiles), POR_PAGINA):
            lote = tiles[p:p + POR_PAGINA]
            alto = max(t.shape[0] for t in lote)
            cols = [np.vstack([np.pad(t, ((0, alto - t.shape[0]), (0, 0)), constant_values=255) for t in lote[k:k + 8]])
                    for k in range(0, len(lote), 8)]
            hmax = max(c.shape[0] for c in cols)
            cols = [np.pad(c, ((0, hmax - c.shape[0]), (0, 0)), constant_values=255) for c in cols]
            cv2.imwrite(f"{salida}/{foto.stem}_{p // POR_PAGINA + 1}.jpg", np.hstack(cols))
        print(foto.name, len(tiles), "recortes")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "fotos")
