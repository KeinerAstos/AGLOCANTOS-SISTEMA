"""Hojas de contacto de los renglones pendientes (con lo que leyó el modelo) para que Claude los transcriba.
  python lote_claude.py N [inicio]   -> pendientes_N.jpg con 12 renglones numerados"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import csv, sys
from pathlib import Path
import cv2, numpy as np
D = Path("datos")
rev = set((D / "revisadas.txt").read_text(encoding="utf-8").split())
et = [r for r in csv.reader(open(D / "etiquetas.csv", encoding="utf-8-sig"), delimiter=";") if r]
conf = {r[0]: float(r[1]) for r in csv.reader(open(D / "confianza.csv", encoding="utf-8-sig"), delimiter=";") if r}
tanda = set((D / "tanda.txt").read_text(encoding="utf-8").split()) if (D / "tanda.txt").exists() else None
from lector import formato
done=set(l.split(';')[0] for l in open('claude_transcripcion.csv',encoding='utf-8') if l.strip())
cola = sorted([r for r in et if r[0] not in rev and r[0] not in done and formato.valido(r[1]) and (tanda is None or r[0] in tanda)], key=lambda r: r[0])        # por hoja, para ver varias escrituras seguidas
ini = int(sys.argv[2]) if len(sys.argv) > 2 else 0
n = int(sys.argv[1]) if len(sys.argv) > 1 else 12
filas = []
for i, (a, t, *_) in enumerate(cola[ini:ini + n], ini):
    im = cv2.imread(str(D / a), cv2.IMREAD_GRAYSCALE)
    im = cv2.resize(im, (1024, 100), interpolation=cv2.INTER_CUBIC)
    im = cv2.cvtColor(im, cv2.COLOR_GRAY2BGR)
    barra = np.full((26, 1024, 3), 40, np.uint8)
    cv2.putText(barra, f"#{i}  {a}   modelo: {t}", (6, 19), cv2.FONT_HERSHEY_SIMPLEX, .6, (0, 255, 255), 1)
    filas += [barra, im]
cv2.imwrite(f"pendientes_{ini}.jpg", np.vstack(filas))
print(len(cola), "pendientes; imagen pendientes_%d.jpg" % ini)
