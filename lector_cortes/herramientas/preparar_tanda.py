"""Arma una tanda de revisión que cubre MUCHAS escrituras distintas: pocos renglones de muchas hojas.

  python preparar_tanda.py                 40 hojas, 8 renglones de cada una (unos 320)
  python preparar_tanda.py --hojas 60 --por-hoja 6

Elige entre lo que ya está en datos/ (después de python lote.py), sin releer las fotos. De cada hoja toma renglones que el
modelo lee como medida válida: unos al azar y los más dudosos. Escribe datos/tanda.txt y revisar.py muestra solo esos.
No toca las hojas de prueba ni lo ya revisado.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import argparse, csv, random
from pathlib import Path

from lector.formato import valido
from lector import filtro_texto, leer as _leer
import cv2, torch
from lector.decodificar import leer_renglon
from lector.modelo import ALTO, ANCHO

p = argparse.ArgumentParser()
p.add_argument("--hojas", type=int, default=40)
p.add_argument("--por-hoja", type=int, default=8)
p.add_argument("--semilla", type=int, default=5)
a = p.parse_args()

D = Path("datos")
EXCLUIDAS = set(Path("hojas_excluidas.txt").read_text(encoding="utf-8").split()) if Path("hojas_excluidas.txt").exists() else set()


def leer(ruta):
    return [r for r in csv.reader(open(ruta, encoding="utf-8-sig"), delimiter=";") if r] if ruta.exists() else []


_red = _leer.cargar_red()


def es_medida(arch):
    im = cv2.imread(str(D / arch), 0)
    if im is None:
        return False
    if im.shape != (ALTO, ANCHO):
        im = cv2.resize(im, (ANCHO, ALTO))
    with torch.no_grad():
        lp = _red(torch.from_numpy(im).float().div(255)[None, None]).log_softmax(2).numpy()[0]
    return filtro_texto.es_medida(im, lp, leer_renglon(lp))


rev = set((D / "revisadas.txt").read_text(encoding="utf-8").split()) if (D / "revisadas.txt").exists() else set()
hojas_rev = {r.rsplit("_c", 1)[0] for r in rev}
hojas_prueba = {r[0].rsplit("_c", 1)[0] for r in leer(Path("prueba/etiquetas.csv"))}
conf = {r[0]: float(r[1]) for r in leer(D / "confianza.csv")}
por_hoja = {}
for arch, texto, *_ in leer(D / "etiquetas.csv"):
    h = arch.rsplit("_c", 1)[0]
    if h in hojas_prueba or h in EXCLUIDAS or arch in rev or texto == "fondos" or not valido(texto):
        continue
    if not es_medida(arch):
        continue
    por_hoja.setdefault(h, []).append(arch)
# primero hojas que todavía no tienen nada revisado (escrituras nuevas); luego las demás
nuevas = sorted(h for h in por_hoja if h not in hojas_rev and len(por_hoja[h]) >= 3)
viejas = sorted(h for h in por_hoja if h in hojas_rev and len(por_hoja[h]) >= 3)
random.Random(a.semilla).shuffle(nuevas)
random.Random(a.semilla).shuffle(viejas)
elegidas = (nuevas + viejas)[:a.hojas]
tanda = []
for h in elegidas:
    buenos = por_hoja[h]
    dudosos = sorted(buenos, key=lambda k: conf.get(k, 1))[:max(1, a.por_hoja // 3)]
    resto = [k for k in buenos if k not in dudosos]
    random.Random(a.semilla).shuffle(resto)
    tanda += (dudosos + resto)[:a.por_hoja]
(D / "tanda.txt").write_text("\n".join(tanda), encoding="utf-8")
print(f"Tanda lista: {len(tanda)} renglones de {len(elegidas)} hojas ({sum(h in nuevas for h in elegidas)} con escrituras nuevas). Ahora: python revisar.py")
