"""Lee una carpeta entera de fotos de hojas.

  python lote.py fotos/               hojas de cuaderno: encuentra solo columnas y renglones
  python lote.py fotos/ --subrayados  hojas con subrayados bajo los números (método anterior)
  python lote.py fotos/ --manual      marcas tú las 4 esquinas de cada columna con el ratón

- El resultado de cada foto queda en salida/<foto>.csv y todo junto en resultado.csv.
- Se guarda salida/<foto>_lineas.jpg con los renglones numerados, para ver qué detectó.
- Se puede interrumpir y volver a correr: salta las fotos ya procesadas (--rehacer para repetirlas).
- Los recortes y las etiquetas para corregir quedan en datos/ (siguiente paso: python revisar.py).
"""
import argparse, csv, json, shutil, time
from pathlib import Path

from lector import leer, listado, notas, orientacion, recortar

EXT = {".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff", ".webp"}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("carpeta")
    p.add_argument("--manual", action="store_true")
    p.add_argument("--subrayados", action="store_true")
    p.add_argument("--sin-ventana", action="store_true", help="con --subrayados: no pedir clics si falla")
    p.add_argument("--rehacer", action="store_true")
    p.add_argument("--notas", action="store_true", help="leer también las notas como texto (lento: ~2 s por nota)")
    a = p.parse_args()
    notas.ACTIVO = a.notas

    fotos = sorted(f for f in Path(a.carpeta).iterdir() if f.suffix.lower() in EXT)
    nombres = [f.stem for f in fotos]
    repetidos = {n for n in nombres if nombres.count(n) > 1}
    if repetidos:
        raise SystemExit(f"Hay fotos con el mismo nombre (aunque cambie la extensión): {sorted(repetidos)}")
    salida, esq = Path("salida"), Path("esquinas")
    salida.mkdir(exist_ok=True)
    red = leer.cargar_red()
    fallidas, inicio = [], time.time()
    rev = Path("datos/revisadas.txt")
    revisadas = set(rev.read_text(encoding="utf-8").split()) if rev.exists() else set()
    hojas_revisadas = {r.rsplit("_c", 1)[0] for r in revisadas}
    pr = Path("prueba/etiquetas.csv")           # las hojas de prueba nunca deben entrar a datos/ (ahí se entrena)
    if pr.exists():
        with open(pr, encoding="utf-8-sig") as f:
            hojas_revisadas |= {r[0].rsplit("_c", 1)[0] for r in csv.reader(f, delimiter=";") if r}

    ex = Path("hojas_excluidas.txt")                 # fotos que no son listas de cortes (facturas, etc.)
    excluidas = set(ex.read_text(encoding="utf-8").split()) if ex.exists() else set()
    for n, foto in enumerate(fotos, 1):
        if foto.stem in excluidas:
            print(f"[{n}/{len(fotos)}] {foto.name}: excluida (hojas_excluidas.txt)")
            continue
        destino = salida / f"{foto.stem}.csv"
        if destino.exists() and not a.rehacer:
            continue
        try:
            img = leer.abrir(foto)
        except Exception as e:
            print(f"[{n}/{len(fotos)}] {foto.name}: no se pudo abrir ({e})")
            fallidas.append(foto.name)
            continue
        columnas, origen = None, "cuaderno"
        if not (a.manual or a.subrayados):
            img, giro = orientacion.orientar(img, red, foto.stem)
            if giro:
                if foto.stem not in orientacion.manuales():
                    orientacion.guardar_manual(foto.stem, giro)      # se recuerda para revisar.py y para repetir la lectura
                print(f"    {foto.name}: girada {giro}°", flush=True)
        if a.manual or a.subrayados:
            esq.mkdir(exist_ok=True)
            guardado = esq / f"{foto.stem}.json"
            columnas = json.loads(guardado.read_text()) if guardado.exists() and not a.manual else []
            origen = "guardadas"
            if not columnas and a.subrayados:
                columnas, origen = recortar.detectar_columnas(img), "subrayados"
                if columnas and not any(recortar.renglones(recortar.enderezar(img, c)) for c in columnas):
                    columnas = []
            if not columnas and not a.sin_ventana:
                columnas, origen = leer.marcar(img), "manual"
            if not columnas:
                print(f"[{n}/{len(fotos)}] {foto.name}: sin columnas, pendiente")
                fallidas.append(foto.name)
                continue
            guardado.write_text(json.dumps(columnas))
        # una hoja con renglones ya etiquetados no debe pisar sus recortes de datos/: se procesa aparte
        destino_datos = "datos_temporal" if foto.stem in hojas_revisadas else "datos"
        filas = leer.procesar(img, columnas, red, foto.stem, destino_datos, depurar=salida / f"{foto.stem}_lineas.jpg")
        if destino_datos == "datos_temporal":
            shutil.rmtree("datos_temporal", ignore_errors=True)
        leer.escribir(destino, filas)
        if destino_datos != "datos":           # esos recortes se borran: las líneas no pueden enseñarle nada al modelo
            filas = [f[:11] + [""] for f in filas]
        listado.escribir_txt(salida / f"{foto.stem}.txt", foto.stem, filas)
        print(f"[{n}/{len(fotos)}] {foto.name} ({origen}): {len(filas)} renglones, "
              f"{sum(bool(f[10]) for f in filas)} a revisar", flush=True)

    todas = []
    for f in sorted(salida.glob("*.csv")):
        with open(f, encoding="utf-8-sig") as fh:
            todas += list(csv.reader(fh, delimiter=";"))[1:]
    leer.escribir("resultado.csv", todas)
    Path("fallidas.txt").write_text("\n".join(fallidas), encoding="utf-8")
    print(f"\nListo en {(time.time() - inicio) / 60:.1f} min: {len(todas)} renglones en resultado.csv"
          + (f"; {len(fallidas)} fotos pendientes en fallidas.txt" if fallidas else ""))


if __name__ == "__main__":
    main()
