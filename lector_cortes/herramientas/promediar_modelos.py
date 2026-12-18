"""Promedia los pesos de varios modelos aceptados (versiones/) y mide si el promedio acierta más en la prueba.

  python herramientas/promediar_modelos.py                 (prueba con los últimos 4 modelos aceptados)
  python herramientas/promediar_modelos.py --guardar       (si el promedio es mejor o igual que lector.pt, lo instala)
Los modelos salen de la misma familia (cada uno parte del anterior), así que promediar sus pesos suele dar un modelo más estable.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import argparse, csv, shutil
import torch
import medir_prueba
from lector import modelo
from lector.modelo import Lector

p = argparse.ArgumentParser()
p.add_argument("--cuantos", type=int, default=4)
p.add_argument("--guardar", action="store_true")
a = p.parse_args()

hist = [r for r in csv.reader(open("versiones/historial.csv", encoding="utf-8-sig"), delimiter=";") if r]
aceptados = [Path("versiones") / r[7] for r in hist if r[6] == "si" and (Path("versiones") / r[7]).exists()][-a.cuantos:]
print("Promediando:", [x.name for x in aceptados])
redes = []
for ruta in aceptados:
    r = Lector()
    modelo.cargar_pesos(r, ruta)
    redes.append(r.state_dict())
prom = {k: (sum(s[k].float() for s in redes) / len(redes)).to(redes[0][k].dtype) if redes[0][k].is_floating_point() else redes[0][k]
        for k in redes[0]}
red = Lector()
red.load_state_dict(prom)
red.eval()
n, ok_prom = medir_prueba.precision(red)
n, ok_act = medir_prueba.precision()
print(f"promedio: {ok_prom}/{n} ({ok_prom / n:.1%})   lector.pt actual: {ok_act}/{n} ({ok_act / n:.1%})")
if a.guardar and ok_prom >= ok_act:
    shutil.copy("lector.pt", "versiones/lector_antes_promedio.pt")
    torch.save(red.state_dict(), "lector.pt")
    print("Promedio instalado como lector.pt")
