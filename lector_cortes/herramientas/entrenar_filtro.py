"""Entrena el filtro medida/texto con lo ya corregido.  python herramientas/entrenar_filtro.py
Medidas = renglones revisados de datos/ con etiqueta válida. Texto = datos/descartadas.txt (lo que se descarta al revisar),
renglones 'fondos' y los descartes de la tanda actual."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import csv, glob, os
import cv2, numpy as np, torch, joblib
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.model_selection import cross_val_predict
from sklearn.metrics import roc_auc_score
from lector import leer, filtro_texto
from lector.decodificar import leer_renglon
from lector.modelo import ALTO, ANCHO

D = Path("datos")
red = leer.cargar_red()
et = {r[0]: r[1] for r in csv.reader(open(D / "etiquetas.csv", encoding="utf-8-sig"), delimiter=";") if r}
rev = set((D / "revisadas.txt").read_text(encoding="utf-8").split())
pos = [a for a in rev if a in et and et[a] != "fondos" and (D / a).exists()]
neg = {a for a, t in et.items() if t == "fondos" and (D / a).exists()}
if (D / "descartadas.txt").exists():
    neg |= {a for a in (D / "descartadas.txt").read_text(encoding="utf-8").split() if (D / a).exists() and a not in et}
if (D / "tanda.txt").exists():
    neg |= {a for a in (D / "tanda.txt").read_text(encoding="utf-8").split() if a not in et and (D / a).exists()}
for f in glob.glob("claude_transcripcion*.csv") + glob.glob("archivo/transcripciones/*.csv"):
    for l in open(f, encoding="utf-8"):
        if l.strip().endswith("DESCARTAR") and (D / l.split(";")[0]).exists() and l.split(";")[0] not in et:
            neg.add(l.split(";")[0])
neg = sorted(neg)
print(len(pos), "medidas,", len(neg), "textos")


def feat(a):
    im = cv2.imread(str(D / a), 0)
    if im.shape != (ALTO, ANCHO):
        im = cv2.resize(im, (ANCHO, ALTO))
    with torch.no_grad():
        lp = red(torch.from_numpy(im).float().div(255)[None, None]).log_softmax(2).numpy()[0]
    return filtro_texto.caracteristicas(im, lp, leer_renglon(lp))


X = np.array([feat(a) for a in pos + neg], float)
y = np.array([1] * len(pos) + [0] * len(neg))
w = np.where(y == 0, len(pos) / max(1, len(neg)) * .5, 1.0)       # los textos son pocos: pesan más
modelo = GradientBoostingClassifier(random_state=0)
pr = cross_val_predict(modelo, X, y, cv=5, method="predict_proba", params={"sample_weight": w})[:, 1]
print("AUC (validación cruzada):", round(roc_auc_score(y, pr), 3))
u = filtro_texto.UMBRAL
print(f"con umbral {u}: medidas conservadas {(pr[y == 1] >= u).mean():.1%}, textos detectados {(pr[y == 0] < u).mean():.1%}")
modelo.fit(X, y, sample_weight=w)
joblib.dump(modelo, filtro_texto.RUTA)
print("guardado", filtro_texto.RUTA.name)
