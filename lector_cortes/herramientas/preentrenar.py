"""Preentrenamiento largo desde cero + ajuste fino con los renglones reales. Instala el modelo SOLO si mejora la prueba.

  python herramientas/preentrenar.py                         (desde la raíz del proyecto)
  python herramientas/preentrenar.py --pasos-pre 20000 --pasos-fino 6000

Fase 1: entrena un modelo NUEVO (pesos al azar) solo con renglones sintéticos. El sintético usa dígitos reales de
        QMNIST agrupados por escritor (recursos/qmnist_escritores.pkl), MNIST y símbolos de HASYv2.
Fase 2: afina ese modelo con datos/ (mitad reales, mitad sintéticos), como mejorar.py pero con más pasos.
Al final mide en prueba/: si acierta MÁS que el modelo actual queda como lector.pt; si no, se restaura el anterior.
Todo queda en versiones/ (pre_<fecha>.pt, lector_<fecha>.pt) y en versiones/historial.csv.
"""
import argparse
import csv
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))

import medir_prueba          # noqa: E402
from mejorar import revisadas_validas, VERSIONES, VISTAS, DATOS   # noqa: E402


def correr(args):
    print(">>", " ".join(args), flush=True)
    return subprocess.run([sys.executable, *args], cwd=RAIZ).returncode


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--pasos-pre", type=int, default=20000)
    p.add_argument("--pasos-fino", type=int, default=6000)
    p.add_argument("--procesos", type=int, help="por defecto 1 con GPU (usa la tarjeta), 4 sin GPU")
    a = p.parse_args()
    if a.procesos is None:
        import torch
        a.procesos = 1 if torch.cuda.is_available() else 4
    VERSIONES.mkdir(exist_ok=True)

    sello = datetime.now().strftime("%Y%m%d_%H%M")
    anterior = VERSIONES / f"lector_antes_{sello}.pt"
    shutil.copy(RAIZ / "lector.pt", anterior)
    n, antes = medir_prueba.precision()
    print(f"Modelo actual: {antes}/{n} ({antes / n:.1%}). Respaldo: {anterior}", flush=True)
    t0 = time.time()

    try:
        # Fase 1: desde cero, solo sintético
        if correr(["entrenar.py", "--pasos", str(a.pasos_pre), "--procesos", str(a.procesos)]) != 0:
            raise RuntimeError("falló la fase 1 (preentrenamiento)")
        pre = VERSIONES / f"pre_{sello}.pt"
        shutil.copy(RAIZ / "lector.pt", pre)
        n, solo_sint = medir_prueba.precision()
        print(f"Fase 1 lista en {(time.time() - t0) / 60:.0f} min: solo sintético = {solo_sint}/{n} "
              f"({solo_sint / n:.1%}). Guardado {pre}", flush=True)

        # Fase 2: ajuste fino con los reales
        if correr(["entrenar.py", "--reales", str(DATOS), "--pasos", str(a.pasos_fino),
                   "--procesos", str(a.procesos), "--desde", str(pre)]) != 0:
            raise RuntimeError("falló la fase 2 (ajuste fino)")
    except Exception as e:
        shutil.copy(anterior, RAIZ / "lector.pt")
        print(f"ERROR: {e}. Se restauró el modelo anterior.")
        return

    n, despues = medir_prueba.precision()
    nuevo = VERSIONES / f"lector_{sello}.pt"
    shutil.copy(RAIZ / "lector.pt", nuevo)
    acepta = despues > antes
    todas = revisadas_validas()
    if acepta:
        VISTAS.write_text("\n".join(sorted(todas)), encoding="utf-8")
        print(f"MODELO NUEVO ACEPTADO: {despues}/{n} ({despues / n:.1%}) vs {antes}/{n} ({antes / n:.1%}) antes.")
    else:
        shutil.copy(anterior, RAIZ / "lector.pt")
        print(f"MODELO NUEVO RECHAZADO: {despues}/{n} ({despues / n:.1%}) no supera {antes}/{n} ({antes / n:.1%}). "
              f"Se conserva el anterior (el nuevo queda en {nuevo}).")
    print(f"Tiempo total: {(time.time() - t0) / 60:.0f} min")
    with open(VERSIONES / "historial.csv", "a", newline="", encoding="utf-8-sig") as f:
        csv.writer(f, delimiter=";").writerow(
            [sello, len(todas), "preentreno", antes, despues, n, "si" if acepta else "no", nuevo.name])


if __name__ == "__main__":
    main()
