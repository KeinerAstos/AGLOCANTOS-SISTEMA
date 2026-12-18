"""Aplica las listas .txt que editaste a mano (salida/<foto>.txt) sobre los resultados.

  python importar_txt.py            todas las listas editadas desde la última lectura
  python importar_txt.py hoja12     solo esa hoja
  python importar_txt.py --crear    crea las listas .txt de hojas ya leídas antes
Reescribe salida/<foto>.csv y resultado.csv, y las correcciones de medidas pasan a datos/ como etiquetas
revisadas: el modelo aprende de ellas la próxima vez que se reentrene (python mejorar.py).
(No lo uses mientras revisar.py esté abierto.) Si hay un error en alguna línea, dice cuál y no toca esa hoja.
"""
import sys
from pathlib import Path

from lector import listado


def crear_desde_csv():
    """Crea la lista .txt de las hojas que ya se leyeron antes (sin pisar las que ya existen)."""
    import csv
    n = 0
    for f in sorted(listado.SALIDA.glob("*.csv")):
        if (listado.SALIDA / f"{f.stem}.txt").exists():
            continue
        with open(f, encoding="utf-8-sig") as fh:
            filas = list(csv.reader(fh, delimiter=";"))[1:]
        listado.escribir_txt(listado.SALIDA / f"{f.stem}.txt", f.stem, filas)
        n += 1
    print(f"{n} listas creadas en salida/")


def main():
    if sys.argv[1:] == ["--crear"]:
        return crear_desde_csv()
    if len(sys.argv) > 1:
        hojas = [Path(a).stem for a in sys.argv[1:]]
    else:    # las listas más nuevas que su csv = las que se editaron
        hojas = [t.stem for t in sorted(listado.SALIDA.glob("*.txt"))
                 if (listado.SALIDA / f"{t.stem}.csv").exists()
                 and t.stat().st_mtime > (listado.SALIDA / f"{t.stem}.csv").stat().st_mtime + 1]
    if not hojas:
        print("No hay listas editadas pendientes de aplicar.")
        return
    for h in hojas:
        try:
            n, c, e = listado.importar(h)
            print(f"{h}: {n} renglones aplicados ({c} corregidos o agregados por ti, {e} le enseñan al modelo)")
        except (ValueError, FileNotFoundError) as e:
            print(f"{h}: NO se aplicó. {e}")
    print(f"resultado.csv actualizado: {listado.juntar()} renglones")


if __name__ == "__main__":
    main()
