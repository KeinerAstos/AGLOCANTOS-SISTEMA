"""Reentrena el modelo con las correcciones nuevas y se queda con él SOLO si no empeora en las hojas de prueba.

  python mejorar.py              reentrena si hay al menos 20 correcciones nuevas
  python mejorar.py --minimo 5   con otro mínimo
  python mejorar.py --forzar     reentrena aunque haya pocas

Qué hace:
  1. Cuenta las correcciones revisadas que el modelo todavía no ha visto (revisar.py o listas .txt importadas).
  2. Guarda una copia del modelo actual en versiones/ y mide su precisión en prueba/ (hojas que nunca se usan para entrenar).
  3. Afina el modelo con todas las correcciones (unos 10 minutos).
  4. Mide el modelo nuevo. Si acierta igual o más, lo deja como lector.pt; si acierta menos, vuelve al anterior.
Cada modelo queda guardado en versiones/ con su fecha, y el historial en versiones/historial.csv.
"""
import argparse
import csv
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

from lector import formato
import medir_prueba

DATOS = Path("datos")
VERSIONES = Path("versiones")
VISTAS = VERSIONES / "entrenadas.txt"          # renglones revisados que ya participaron en un entrenamiento


def revisadas_validas():
    rev = DATOS / "revisadas.txt"
    if not rev.exists():
        return set()
    ok = set(rev.read_text(encoding="utf-8").split())
    with open(DATOS / "etiquetas.csv", encoding="utf-8-sig") as f:
        return {a for a, t in csv.reader(f, delimiter=";") if a in ok and t and formato.valido(t)}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--minimo", type=int, default=20)
    p.add_argument("--pasos", type=int, default=1500)
    p.add_argument("--procesos", type=int, help="por defecto 1 con GPU (usa la tarjeta), 4 sin GPU")
    p.add_argument("--forzar", action="store_true")
    a = p.parse_args()
    if a.procesos is None:
        import torch
        a.procesos = 1 if torch.cuda.is_available() else 4
    VERSIONES.mkdir(exist_ok=True)

    todas = revisadas_validas()
    vistas = set(VISTAS.read_text(encoding="utf-8").split()) if VISTAS.exists() else set()
    nuevas = todas - vistas
    print(f"{len(todas)} renglones corregidos en total, {len(nuevas)} nuevos desde el último entrenamiento.")
    if len(nuevas) < a.minimo and not a.forzar:
        print(f"Todavía son pocos (mínimo {a.minimo}). Sigue corrigiendo, o usa --forzar.")
        return

    n, antes = medir_prueba.precision()
    sello = datetime.now().strftime("%Y%m%d_%H%M")
    anterior = VERSIONES / f"lector_antes_{sello}.pt"
    shutil.copy("lector.pt", anterior)
    print(f"Modelo actual: {antes}/{n} aciertos en las hojas de prueba ({antes / n:.1%}). Entrenando...")

    r = subprocess.run([sys.executable, "entrenar.py", "--reales", str(DATOS), "--pasos", str(a.pasos),
                        "--procesos", str(a.procesos), "--desde", str(anterior)])
    if r.returncode != 0:
        shutil.copy(anterior, "lector.pt")
        print("El entrenamiento falló: se conserva el modelo anterior.")
        return
    n, despues = medir_prueba.precision()
    acepta = despues >= antes
    nuevo = VERSIONES / f"lector_{sello}.pt"
    shutil.copy("lector.pt", nuevo)
    if acepta:
        VISTAS.write_text("\n".join(sorted(todas)), encoding="utf-8")
        print(f"MODELO NUEVO ACEPTADO: {despues}/{n} ({despues / n:.1%}) vs {antes}/{n} ({antes / n:.1%}) antes.")
    else:
        shutil.copy(anterior, "lector.pt")
        print(f"MODELO NUEVO RECHAZADO: {despues}/{n} ({despues / n:.1%}) es peor que {antes}/{n} ({antes / n:.1%}). Se conserva el anterior.")
    nueva_fila = not (VERSIONES / "historial.csv").exists()
    with open(VERSIONES / "historial.csv", "a", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        if nueva_fila:
            w.writerow(["fecha", "correcciones", "nuevas", "aciertos_antes", "aciertos_despues", "prueba", "aceptado", "archivo"])
        w.writerow([sello, len(todas), len(nuevas), antes, despues, n, "si" if acepta else "no", nuevo.name])


if __name__ == "__main__":
    main()
