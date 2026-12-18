"""Vuelve a leer hojas concretas (p. ej. tras mejorar la detección) sin tocar las que ya tienen renglones revisados.

  python herramientas/releer_hojas.py hoja287 hoja290 ...
Respalda los csv de datos/, borra los renglones sin revisar de esas hojas (y sus recortes) y los vuelve a generar.
No lo corras con revisar.py o mejorar.py abiertos.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import csv, os, shutil, subprocess

D = Path("datos")
hojas = sys.argv[1:]
rev = set((D / "revisadas.txt").read_text(encoding="utf-8").split())
bloqueadas = [h for h in hojas if any(r.startswith(h + "_c") for r in rev)]
usar = list(hojas)
if bloqueadas:
    print("Con renglones revisados: se conservan renombrados como <hoja>v1_...:", len(bloqueadas))
resp = Path("archivo/respaldos/datos_csv_antes_releer")
resp.mkdir(parents=True, exist_ok=True)
for f in ["etiquetas.csv", "confianza.csv", "cantos.csv", "notas.csv", "revisadas.txt"]:
    shutil.copy(D / f, resp / f)
def renombrar(nombre):
    """hoja279_c0_03.png -> hoja279v1_c0_03.png (solo las revisadas de las hojas bloqueadas)."""
    h = nombre.rsplit("_c", 1)[0]
    return nombre.replace(h + "_c", h + "v1_c", 1) if h in bloqueadas else nombre


if bloqueadas:
    revs = {r for r in rev if r.rsplit("_c", 1)[0] in bloqueadas}
    for r in revs:                                   # los recortes revisados cambian de nombre (y sus _ctx)
        for suf in ("", "_ctx"):
            a = D / (r.replace(".png", suf + ".png"))
            if a.exists():
                a.rename(D / renombrar(r).replace(".png", suf + ".png"))
    for f in ["etiquetas.csv", "confianza.csv", "cantos.csv", "notas.csv"]:
        filas = [r for r in csv.reader(open(D / f, encoding="utf-8-sig"), delimiter=";") if r]
        nuevas = [([renombrar(r[0])] + r[1:]) if r[0] in revs else r for r in filas]
        tmp = D / (f + ".tmp")
        with open(tmp, "w", newline="", encoding="utf-8-sig") as o:
            csv.writer(o, delimiter=";").writerows(nuevas)
        os.replace(tmp, D / f)
    (D / "revisadas.txt").write_text(chr(10).join(sorted(renombrar(r) if r in revs else r for r in rev)), encoding="utf-8")
    vis = Path("versiones/entrenadas.txt")
    if vis.exists():
        vis.write_text(chr(10).join(renombrar(r) if r in revs else r for r in vis.read_text(encoding="utf-8").split()), encoding="utf-8")
    cl = Path("datos/revisadas_claude.txt")
    if cl.exists():
        cl.write_text(chr(10).join(renombrar(r) if r in revs else r for r in cl.read_text(encoding="utf-8").split()), encoding="utf-8")
    usar_borrar = list(usar)
for f in ["etiquetas.csv", "confianza.csv", "cantos.csv", "notas.csv"]:
    filas = [r for r in csv.reader(open(D / f, encoding="utf-8-sig"), delimiter=";") if r]
    quedan = [r for r in filas if r[0].rsplit("_c", 1)[0] not in usar]
    tmp = D / (f + ".tmp")
    with open(tmp, "w", newline="", encoding="utf-8-sig") as o:
        csv.writer(o, delimiter=";").writerows(quedan)
    os.replace(tmp, D / f)
for png in D.glob("hoja*.png"):
    if png.name.rsplit("_c", 1)[0] in usar:
        png.unlink()
# las transcripciones viejas de esas hojas ya no corresponden a los nuevos recortes
ct = Path("claude_transcripcion.csv")
if ct.exists():
    L = [l for l in ct.read_text(encoding="utf-8").split("\n") if l.strip()]
    L = [l for l in L if l.split(";")[0].rsplit("_c", 1)[0] not in usar]
    tmp = Path("claude_transcripcion.csv.tmp")
    tmp.write_text("\n".join(L) + "\n", encoding="utf-8")
    os.replace(tmp, ct)
tmp = Path("fotos_tmp_releer")
tmp.mkdir(exist_ok=True)
for h in usar:
    for f in Path("fotos").glob(h + ".*"):
        shutil.copy(f, tmp / f.name)
subprocess.run([sys.executable, "lote.py", str(tmp), "--rehacer"])
shutil.rmtree(tmp, ignore_errors=True)
