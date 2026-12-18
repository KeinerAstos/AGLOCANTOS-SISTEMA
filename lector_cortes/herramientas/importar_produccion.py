"""Pasa a datos/ lo que la gente corrigió en la página web (cola_produccion/), para que el modelo aprenda de eso.

  python herramientas/importar_produccion.py      (NO lo corras mientras entrena mejorar.py)

Después: python mejorar.py   (reentrena y solo acepta el modelo si no empeora en la prueba)
y python herramientas/entrenar_filtro.py   (el filtro medida/texto aprende de lo marcado como texto).
Cada trabajo importado se mueve a cola_produccion/_importadas/.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import csv, shutil

D = Path("datos")
COLA = Path("cola_produccion")


def filas(ruta):
    if not ruta.exists():
        return []
    with open(ruta, encoding="utf-8-sig") as f:
        return [r for r in csv.reader(f, delimiter=";") if r]


def anexar(ruta, nuevas):
    ya = {r[0] for r in filas(ruta)}
    nuevas = [r for r in nuevas if r[0] not in ya]
    with open(ruta, "a", newline="", encoding="utf-8-sig") as f:
        csv.writer(f, delimiter=";").writerows(nuevas)


total = textos = 0
hechos = Path("cola_produccion/_importadas")
for t in sorted(p for p in COLA.glob("*") if p.is_dir() and not p.name.startswith("_")):
    rev = set((t / "revisadas.txt").read_text(encoding="utf-8").split()) if (t / "revisadas.txt").exists() else set()
    et = [r for r in filas(t / "etiquetas.csv") if r[0] in rev]
    for r in et:
        shutil.copy(t / r[0], D / r[0])
    anexar(D / "etiquetas.csv", et)
    anexar(D / "cantos.csv", [r for r in filas(t / "cantos.csv") if r[0] in rev])
    anexar(D / "notas.csv", [r for r in filas(t / "notas.csv") if r[0] in rev])
    con_rev = {r[0] for r in et}
    # las etiquetas importadas quedan como revisadas
    ya = set((D / "revisadas.txt").read_text(encoding="utf-8").split()) if (D / "revisadas.txt").exists() else set()
    (D / "revisadas.txt").write_text("\n".join(sorted(ya | con_rev)), encoding="utf-8")
    if (t / "descartadas.txt").exists():
        neg = [a for a in (t / "descartadas.txt").read_text(encoding="utf-8").split() if (t / a).exists()]
        for a in neg:
            shutil.copy(t / a, D / a)
        with open(D / "descartadas.txt", "a", encoding="utf-8") as f:
            f.write("\n".join(neg) + "\n")
        textos += len(neg)
    total += len(et)
    hechos.mkdir(exist_ok=True)
    shutil.move(str(t), str(hechos / t.name))
print(f"{total} renglones corregidos y {textos} marcados como texto pasaron a datos/")
