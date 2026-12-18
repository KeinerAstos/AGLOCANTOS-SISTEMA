"""Lee una foto de la hoja con el modelo entrenado.

  python leer.py hoja.jpg
     Se abre la foto: haz clic en las 4 esquinas de cada columna
     (arriba-izq, arriba-der, abajo-der, abajo-izq). Enter para terminar.

Genera hoja.csv (el resultado) y datos/ (recortes + etiquetas.csv).
Corrige datos/etiquetas.csv y entrena con:  python entrenar.py --reales datos
"""
import argparse, csv, json
from pathlib import Path

import cv2
import numpy as np
import torch
from PIL import Image, ImageOps

from lector import cuaderno
from lector import filtro_texto, notas
from lector import recortar
from lector.decodificar import fin_en_pixeles, leer_renglon
from lector.formato import a_numero, incompleta, partes, valido
from lector import modelo
from lector.modelo import ANCHO, Lector

COLUMNAS = ["hoja", "seccion", "cantidad", "largo", "ancho", "largo1", "largo2", "ancho1", "ancho2", "nota", "revisar"]
GAP_MAX = 6.0           # una lectura válida más de 6 (log-prob) peor que la mejor libre se considera sospechosa -> nota


def abrir(ruta):
    img = ImageOps.exif_transpose(Image.open(ruta)).convert("RGB")
    return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)


def marcar(img):
    esc = min(1.0, 900 / img.shape[0])
    vista = cv2.resize(img, None, fx=esc, fy=esc)
    puntos = []

    def clic(ev, x, y, *_):
        if ev == cv2.EVENT_LBUTTONDOWN:
            puntos.append((x / esc, y / esc))
            cv2.circle(vista, (x, y), 5, (0, 0, 255), -1)

    cv2.namedWindow("4 esquinas por columna, Enter para terminar")
    cv2.setMouseCallback("4 esquinas por columna, Enter para terminar", clic)
    while True:
        cv2.imshow("4 esquinas por columna, Enter para terminar", vista)
        k = cv2.waitKey(30)
        if k == 27:                       # Esc: saltar esta foto
            cv2.destroyAllWindows()
            return None
        if k == 13 and puntos and len(puntos) % 4 == 0:
            break
    cv2.destroyAllWindows()
    return [puntos[i:i + 4] for i in range(0, len(puntos), 4)]


def cargar_red():
    red = Lector()
    modelo.cargar_pesos(red, Path(__file__).resolve().parent.parent / "lector.pt")
    return red.eval()


def lee_una_medida(red):
    """Función que dice si un recorte (ya normalizado) se lee como UNA sola medida (un solo 'x'): sirve para juntar
    "2 Piezas" con "de 103,6 x 9" o "2=126.5" con "x30" sin juntar dos columnas de medidas completas."""
    def f(rec):
        with torch.no_grad():
            lp = red(torch.from_numpy(rec).float().div(255)[None, None]).log_softmax(2).numpy()[0]
        res = leer_renglon(lp)
        return res["valido"] and res["gap"] < GAP_MAX and res["texto"].count("x") == 1
    return f


def hojas_piezas():
    """Hojas del estilo "N Piezas de A x B" (lista en hojas_piezas.txt): ahí siempre se une la cantidad con su medida."""
    ruta = Path(__file__).resolve().parent.parent / "hojas_piezas.txt"
    return set(ruta.read_text(encoding="utf-8").split()) if ruta.exists() else set()


def grupos_cuaderno(img, red=None, forzar=False):
    """Renglones de una hoja de cuaderno, agrupados por columna: [(columna, [items])].
    Cada item: (recorte normalizado, cantos, zona de cantos, recorte en gris sin normalizar, función que da el recorte a color)."""
    gris, renglones, recortes = cuaderno.leer_hoja(img, lee_una_medida(red) if red is not None else None, forzar)
    res = {}
    for r, rec in zip(renglones, recortes):
        res.setdefault(r["col"], []).append((rec, r["cantos"], cuaderno.recorte_cantos(r),
                                             cuaderno.recortar_renglon(gris, r, crudo=True),
                                             lambda r=r: cuaderno.recortar_color(img, r)))
    return sorted(res.items())


def _anexar(ruta, filas, clave=0):
    """Agrega filas a un csv sin repetir (por la primera columna) ni pisar lo ya corregido."""
    ruta = Path(ruta)
    ya = set()
    if ruta.exists():
        with open(ruta, encoding="utf-8-sig") as f:
            ya = {r[0] for r in csv.reader(f, delimiter=";") if r}
    nuevas = [f for f in filas if f[clave] not in ya]
    with open(ruta, "a", newline="", encoding="utf-8-sig") as f:
        csv.writer(f, delimiter=";").writerows(nuevas)
    return nuevas


def procesar(img, columnas, red, nombre, datos, depurar=None, color=False):
    """Lee las columnas de una foto. Guarda recortes en datos/ y devuelve las filas del resultado.
    columnas=None -> hoja de cuaderno (detección automática); si no, lista de esquinas.
    color=True -> guarda también <renglón>_color.jpg (el renglón a color, para que la persona lo vea en la página web).
    Cada renglón puede ser: una medida (con su nota al final, si la tiene), 'fondos', o solo una nota."""
    datos = Path(datos)
    datos.mkdir(exist_ok=True)
    filas, etiquetas, seccion = [], [], "cortes"
    if columnas is None:
        forzar = nombre in hojas_piezas() or (nombre.startswith('prod') and cuaderno.es_estilo_piezas(img, lee_una_medida(red)))
        grupos = grupos_cuaderno(img, red, forzar)
        if depurar:
            gris, rs, _ = cuaderno.leer_hoja(img, lee_una_medida(red), forzar)
            cv2.imwrite(str(depurar), cuaderno.dibujar(gris, rs))
    else:
        grupos = [(c, [(recortar.normalizar(r), (0, 0, 0, 0), None, r, None)
                       for r in recortar.renglones(recortar.enderezar(img, p))])
                  for c, p in enumerate(columnas)]
    lista_cantos, lista_notas = [], []
    for c, items in grupos:
        if not items:
            continue
        x = torch.from_numpy(np.stack([it[0] for it in items])).float().div(255).unsqueeze(1)
        with torch.no_grad():
            logp = red(x).log_softmax(2).numpy()
        for i, ((rec, cant, zona, crudo, a_color), lp) in enumerate(zip(items, logp)):
            archivo = f"{nombre}_c{c}_{i:02d}.png"
            cv2.imwrite(str(datos / archivo), rec)
            if color and a_color is not None:
                try:
                    cv2.imwrite(str(datos / archivo.replace(".png", "_color.jpg")), a_color(), [cv2.IMWRITE_JPEG_QUALITY, 85])
                except Exception:
                    pass                                                                # sin vista a color: la web usa el recorte en gris
            if zona is not None:
                cv2.imwrite(str(datos / archivo.replace(".png", "_canto.png")), zona)
            lista_cantos.append([archivo, *cant])
            res = leer_renglon(lp)
            p_medida = filtro_texto.prob_medida(rec, lp, res)
            es_medida = res["valido"] and res["gap"] < GAP_MAX and p_medida >= filtro_texto.UMBRAL
            nota, motivo, parte_nota = "", "", None
            if res["texto"] == "fondos" and es_medida:
                seccion = "fondos"
                etiquetas.append([archivo, "fondos", f"{res['conf']:.3f}"])
                continue
            if es_medida:
                corte = fin_en_pixeles(res)
                if corte < ANCHO - 40 and int((rec[:, corte:] > 90).sum()) > 150:      # hay escritura después de la medida
                    parte_nota = crudo[:, int(corte / ANCHO * crudo.shape[1]):]
            else:
                parte_nota = crudo                                                      # el renglón entero es una nota
            if parte_nota is not None and parte_nota.size:
                cv2.imwrite(str(datos / archivo.replace(".png", "_nota.png")), parte_nota)
                nota = notas.leer_texto(parte_nota) or ""
                lista_notas.append([archivo, nota])
            etiquetas.append([archivo, res["texto"], f"{res['conf']:.3f}"])
            if es_medida:
                cantidad, largo, ancho = partes(res["texto"])
                motivo = "" if res["conf"] > 0.8 else "poca confianza"
                if incompleta(res["texto"]):
                    motivo = (motivo + " " if motivo else "") + "medida incompleta"
                elif cantidad == "":
                    motivo = (motivo + " " if motivo else "") + "sin cantidad"
                if nota == "" and parte_nota is not None:
                    motivo = (motivo + " " if motivo else "") + "nota sin leer"
                filas.append([nombre, seccion, cantidad, largo.replace(".", ","), ancho.replace(".", ","),
                              *cant, nota, motivo, archivo, round(p_medida, 3), round(res['conf'], 3)])
            else:
                filas.append([nombre, "nota", "", "", "", 0, 0, 0, 0, nota, "nota sin leer" if not nota else "nota", archivo, round(p_medida, 3), round(res['conf'], 3)])

    nuevas = _anexar(datos / "etiquetas.csv", [e[:2] for e in etiquetas])
    hechas = {n[0] for n in nuevas}
    _anexar(datos / "cantos.csv", lista_cantos)
    _anexar(datos / "notas.csv", lista_notas)
    _anexar(datos / "confianza.csv", [[e[0], e[2]] for e in etiquetas if e[0] in hechas])
    return filas


def escribir(ruta, filas):
    with open(ruta, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(COLUMNAS)
        w.writerows(fila[:len(COLUMNAS)] for fila in filas)       # el 12º dato (recorte de origen) no va en el csv


def main():
    p = argparse.ArgumentParser()
    p.add_argument("foto")
    p.add_argument("--esquinas", help="JSON con las columnas, para no hacer clic")
    p.add_argument("--manual", action="store_true", help="marcar las esquinas con el ratón en vez de detectar renglones solo")
    a = p.parse_args()

    img = abrir(a.foto)
    columnas = json.loads(Path(a.esquinas).read_text()) if a.esquinas else (marcar(img) if a.manual else None)
    nombre = Path(a.foto).stem
    filas = procesar(img, columnas, cargar_red(), nombre, "datos", depurar=f"{nombre}_lineas.jpg")
    escribir(f"{nombre}.csv", filas)
    from lector import listado
    listado.escribir_txt(f"{nombre}.txt", nombre, filas)
    print(f"{len(filas)} renglones, {sum(bool(f[10]) for f in filas)} para revisar -> {nombre}.csv")


if __name__ == "__main__":
    main()
