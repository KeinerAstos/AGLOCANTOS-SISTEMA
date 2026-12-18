"""Aplica las transcripciones hechas por Claude (claude_transcripcion.csv) a los renglones que SIGUEN pendientes.
Ciérrese revisar.py antes. No pisa nada que una persona ya haya revisado. Deja la lista en datos/revisadas_claude.txt
(si algo salió mal, esos renglones se pueden volver a poner como pendientes borrándolos de revisadas.txt)."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import csv
from pathlib import Path

from lector import formato

D = Path("datos")


def leer(p):
    return [r for r in csv.reader(open(p, encoding="utf-8-sig"), delimiter=";") if r] if p.exists() else []


def escribir(p, filas):
    tmp = p.with_name(p.name + ".tmp")
    with open(tmp, "w", newline="", encoding="utf-8-sig") as f:
        csv.writer(f, delimiter=";").writerows(filas)
    tmp.replace(p)


rev = set((D / "revisadas.txt").read_text(encoding="utf-8").split())
et = leer(D / "etiquetas.csv")
por = {r[0]: r for r in et}
claude = [r for r in leer(Path("claude_transcripcion.csv")) if len(r) >= 2]
puestas = descartadas = saltadas = 0
nuevas, quitar = [], set()
for a, t in claude:
    if a not in por or a in rev:
        saltadas += 1
        continue
    if t == "DESCARTAR":
        quitar.add(a)
        descartadas += 1
    elif formato.valido(t):
        por[a][1] = t
        nuevas.append(a)
        puestas += 1
    else:
        print("no válida, se salta:", a, t)
        saltadas += 1
et = [r for r in et if r[0] not in quitar]
escribir(D / "etiquetas.csv", et)
for n in ("confianza.csv", "cantos.csv", "notas.csv"):
    escribir(D / n, [r for r in leer(D / n) if r[0] not in quitar])
for a in quitar:
    for suf in (".png", "_canto.png", "_nota.png", "_ctx.png"):
        (D / a.replace(".png", suf)).unlink(missing_ok=True)
rev |= set(nuevas)
(D / "revisadas.txt").write_text("\n".join(sorted(rev)), encoding="utf-8")
prev = set((D / "revisadas_claude.txt").read_text(encoding="utf-8").split()) if (D / "revisadas_claude.txt").exists() else set()
(D / "revisadas_claude.txt").write_text("\n".join(sorted(prev | set(nuevas))), encoding="utf-8")
print(f"{puestas} etiquetadas, {descartadas} descartadas, {saltadas} saltadas (ya revisadas por ti o inexistentes)")
