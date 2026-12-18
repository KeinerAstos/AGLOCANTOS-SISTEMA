r"""Corrige las etiquetas de datos/ viendo cada recorte. Las letras que el modelo duda salen en color
(rojo = muy dudosa, naranja = dudosa) y el cursor empieza en la más dudosa: solo dices cuál es.

  python revisar.py            solo los dudosos (confianza baja o formato raro)
  python revisar.py --todos    todos los recortes sin revisar
  python revisar.py --todas    ignora la tanda (datos/tanda.txt) y muestra todos los pendientes
  python revisar.py --repasar  vuelve a mostrar también los ya revisados (para repasar lo que transcribió otro)

Teclas:
  flechas izq/der   elegir otra letra (la elegida está subrayada)
  0-9 . , x = ) > - d e y ESPACIO   escribir (> es la flecha; 'de' para '2 Tablas de 72x32', sin escribir 'Tablas'): reemplaza la letra elegida y pasa a la siguiente
  +                 insertar un hueco antes de la letra elegida (luego escribe lo que falta)
  Retroceso         borrar la letra elegida
  q w a s           alternar canto: q=largo1 (arriba)  w=largo2 (abajo)  a=ancho1 (izq)  s=ancho2 (der)
  flecha der. al final  deja el cursor DESPUÉS de la última letra: lo que escribas se agrega (si el modelo se comió letras)
  v                 ver/ocultar la foto ampliada del renglón (las rayas naranjas marcan lo que alcanza a ver el modelo)
  +                 (los huecos "?" se quitan al aceptar)
  n                 escribir la nota de este renglón (texto libre; Enter termina, Esc cancela)
  Tab               poner "fondos"
  Enter             esta línea está bien (se guarda lo que ves)
  \                 descartar el recorte (cortado, doble, no es un renglón)
  Esc               guardar y salir
El avance se guarda solo: puedes salir y seguir otro día.
"""
import argparse, csv
from pathlib import Path

import cv2
import numpy as np
import torch

from lector.decodificar import leer_renglon
from lector.formato import valido
from lector.modelo import ALFABETO, ALTO, ANCHO

DATOS = Path("datos")
VALIDAS = set("0123456789.,x=)>-de ")      # el espacio (barra espaciadora) también separa la cantidad: "2 201.5x14"
FLECHA_IZQ, FLECHA_DER = 2424832, 2555904


def leer_csv(ruta):
    if not ruta.exists():
        return []
    with open(ruta, encoding="utf-8-sig") as f:
        return [r for r in csv.reader(f, delimiter=";") if r]


def guardar(etiquetas, revisadas, cantos=None, notas=None):
    if notas is not None:
        with open(DATOS / "notas.csv", "w", newline="", encoding="utf-8-sig") as f:
            csv.writer(f, delimiter=";").writerows([k, v] for k, v in notas.items())
    if cantos is not None:
        with open(DATOS / "cantos.csv", "w", newline="", encoding="utf-8-sig") as f:
            csv.writer(f, delimiter=";").writerows([k, *v] for k, v in cantos.items())
    with open(DATOS / "etiquetas.csv", "w", newline="", encoding="utf-8-sig") as f:
        csv.writer(f, delimiter=";").writerows(etiquetas)
    (DATOS / "revisadas.txt").write_text("\n".join(sorted(revisadas)), encoding="utf-8")


def editar(texto, cur, tecla):
    """Aplica una tecla al texto con cursor. Devuelve (texto, cursor). Función pura, para poder probarla."""
    if tecla == FLECHA_IZQ:
        return texto, max(0, cur - 1)
    if tecla == FLECHA_DER:
        return texto, min(len(texto), cur + 1)               # puede pasar de la última letra: ahí se agregan letras
    if tecla == 8 and texto:                                   # retroceso: borra la letra elegida (o la última si el cursor está al final)
        if cur >= len(texto):
            cur = len(texto) - 1
        texto = texto[:cur] + texto[cur + 1:]
        return texto, min(cur, len(texto))
    if tecla == 9:
        return "fondos", 0
    if tecla == ord("+"):
        return texto[:cur] + "?" + texto[cur:], cur
    if 0 <= tecla < 256 and chr(tecla) in VALIDAS:
        c = chr(tecla)
        if texto == "fondos" or not texto:
            return c, 0
        texto = texto[:cur] + c + texto[cur + 1:]                # al final del texto agrega en vez de reemplazar
        return texto, min(cur + 1, len(texto))
    return texto, cur


def dibujar(base, texto, cur, probs, pos, total, canto_img=None, lados=(0, 0, 0, 0), nota_img=None, nota=None):
    ancho = base.shape[1]
    extra = (90 if canto_img is not None else 0) + (80 if nota is not None else 0)
    vista = np.full((base.shape[0] + 120 + extra, ancho, 3), 30, np.uint8)
    vista[:base.shape[0]] = base
    if canto_img is not None:
        ci = cv2.cvtColor(canto_img, cv2.COLOR_GRAY2BGR)[:80, :ancho - 260]
        vista[base.shape[0] + 120:base.shape[0] + 120 + ci.shape[0], 10:10 + ci.shape[1]] = ci
        for k, (nom, on) in enumerate(zip(("q largo1", "w largo2", "a ancho1", "s ancho2"), lados)):
            cv2.putText(vista, nom, (ancho - 250 + (k % 2) * 125, base.shape[0] + 150 + (k // 2) * 30),
                        cv2.FONT_HERSHEY_SIMPLEX, .55, (0, 255, 0) if on else (110, 110, 110), 2)
    y = base.shape[0] + 55
    x = 10
    for i, c in enumerate(texto):
        p = probs[i] if probs and i < len(probs) else 1.0
        color = (0, 220, 0) if p >= .9 else ((0, 165, 255) if p >= .6 else (0, 0, 255))
        c = "_" if c == " " else c                       # el espacio se muestra como un guion bajo
        (w, _), _ = cv2.getTextSize(c, cv2.FONT_HERSHEY_SIMPLEX, 1.5, 2)
        w = max(w, 18)
        if i == cur:
            cv2.line(vista, (x, y + 10), (x + w, y + 10), (255, 255, 255), 3)
        cv2.putText(vista, c, (x, y), cv2.FONT_HERSHEY_SIMPLEX, 1.5, color, 2)
        x += w + 4
    if cur >= len(texto):                                      # hueco final: lo que escribas se agrega aquí
        cv2.line(vista, (x, y + 10), (x + 24, y + 10), (255, 255, 255), 3)
    if nota is not None:
        y_n = base.shape[0] + 120 + (90 if canto_img is not None else 0)
        if nota_img is not None:
            ni = cv2.cvtColor(cv2.resize(nota_img, (min(ancho // 2, 400), 60)), cv2.COLOR_GRAY2BGR)
            vista[y_n:y_n + 60, 10:10 + ni.shape[1]] = ni
        cv2.putText(vista, "nota: " + nota + "_", (min(ancho // 2, 400) + 30, y_n + 40), cv2.FONT_HERSHEY_SIMPLEX, .8, (255, 200, 0), 2)
    cv2.putText(vista, f"{pos}/{total}   flechas=elegir letra  escribir=reemplazar  +=insertar  Enter=ok  barra-invertida=descartar  Esc=salir",
                (10, base.shape[0] + 100), cv2.FONT_HERSHEY_SIMPLEX, .5, (200, 200, 200), 1)
    return vista


def esperar_tecla():
    """Espera una tecla. Mientras la ventana esté minimizada no pasa nada; si se cierra devuelve None."""
    while True:
        k = cv2.waitKeyEx(200)
        if k != -1:
            return k
        if cv2.getWindowProperty("revisar", cv2.WND_PROP_VISIBLE) < 1:
            return None


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--todos", action="store_true")
    p.add_argument("--repasar", action="store_true", help="incluir también los renglones ya revisados")
    p.add_argument("--todas", action="store_true", help="ignorar datos/tanda.txt y mostrar todos los pendientes")
    p.add_argument("--sin-contexto", action="store_true", help="no generar la vista ampliada")
    p.add_argument("--umbral", type=float, default=0.95)
    a = p.parse_args()

    etiquetas = [r[:2] for r in leer_csv(DATOS / "etiquetas.csv")]
    conf = {r[0]: float(r[1]) for r in leer_csv(DATOS / "confianza.csv")}
    rev = DATOS / "revisadas.txt"
    revisadas = set(rev.read_text(encoding="utf-8").split()) if rev.exists() else set()
    notas = {r_[0]: r_[1] for r_ in leer_csv(DATOS / "notas.csv") if len(r_) >= 2}
    cantos = {r_[0]: [int(v) for v in r_[1:5]] for r_ in leer_csv(DATOS / "cantos.csv") if len(r_) >= 5}
    try:
        from lector import leer
        red = leer.cargar_red()
    except Exception:
        red = None

    def dudoso(arch, texto):
        return a.todos or a.repasar or conf.get(arch, 0) < a.umbral or not valido(texto)

    cola = sorted((i for i, (arch, t) in enumerate(etiquetas) if (a.repasar or arch not in revisadas) and (a.repasar or dudoso(arch, t))),
                  key=lambda i: conf.get(etiquetas[i][0], 0))
    tanda = DATOS / "tanda.txt"
    if tanda.exists() and not a.todas and not a.repasar:        # solo los renglones elegidos por preparar_tanda.py
        elegidos = set(tanda.read_text(encoding="utf-8").split())
        cola = [i for i in cola if etiquetas[i][0] in elegidos]
    if not cola:
        print("No hay nada pendiente de revisar.")
        return
    if not a.sin_contexto:
        from lector import contexto
        faltan = [etiquetas[i][0] for i in cola]
        if any(not (DATOS / f.replace(".png", "_ctx.png")).exists() for f in faltan):
            print("Preparando la vista ampliada de cada renglón (una sola vez, puede tardar unos minutos)...")
            contexto.generar(faltan, DATOS)
    cv2.namedWindow("revisar", cv2.WINDOW_NORMAL)            # con botones de minimizar/maximizar y redimensionable
    cv2.resizeWindow("revisar", 1200, 800)
    ver_ctx = True
    descartar, hechos = set(), 0
    for pos, i in enumerate(cola, 1):
        arch, texto = etiquetas[i]
        img = cv2.imread(str(DATOS / arch), cv2.IMREAD_GRAYSCALE)
        if img is None:
            descartar.add(arch)
            continue
        probs = None
        if img.shape != (ALTO, ANCHO):
            img = cv2.resize(img, (ANCHO, ALTO), interpolation=cv2.INTER_CUBIC)   # recortes guardados con otra resolución
        if red is not None:
            with torch.no_grad():
                lp = red(torch.from_numpy(img).float().div(255)[None, None]).log_softmax(2).numpy()[0]
            res = leer_renglon(lp)
            if res["texto"] == texto:                           # solo se colorea si lo que se ve es lo que leyó el modelo
                probs = res["probs"]
        cur = int(np.argmin(probs)) if probs else 0
        canto_img = cv2.imread(str(DATOS / arch.replace(".png", "_canto.png")), cv2.IMREAD_GRAYSCALE)
        lados = cantos.setdefault(arch, [0, 0, 0, 0])
        nota_img = cv2.imread(str(DATOS / arch.replace(".png", "_nota.png")), cv2.IMREAD_GRAYSCALE)
        hay_nota = nota_img is not None or arch in notas
        ctx = cv2.imread(str(DATOS / arch.replace(".png", "_ctx.png")))
        base = cv2.cvtColor(cv2.resize(img, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC), cv2.COLOR_GRAY2BGR)
        salir = False
        while True:
            vista = dibujar(base, texto, cur, probs, pos, len(cola), canto_img, lados,
                            nota_img, notas.get(arch, "") if hay_nota else None)
            if ver_ctx and ctx is not None:
                c2 = cv2.resize(ctx, (vista.shape[1], int(ctx.shape[0] * vista.shape[1] / ctx.shape[1])))
                vista = np.vstack([c2, vista])
            cv2.imshow("revisar", vista)
            k = esperar_tecla()
            if k is None:                                          # cerraste la ventana con la X: se guarda y se sale
                salir = True
                break
            if k == ord("v"):
                ver_ctx = not ver_ctx
                continue
            if k == 13:
                etiquetas[i][1] = texto.replace("?", "")
                revisadas.add(arch)
                hechos += 1
                break
            if k == 27:
                salir = True
                break
            if k == ord("\\"):
                descartar.add(arch)
                break
            if k == ord("n"):
                nota = notas.get(arch, "")
                while True:
                    hay_nota = True
                    cv2.imshow("revisar", dibujar(base, texto, cur, probs, pos, len(cola), canto_img, lados, nota_img, nota))
                    t = esperar_tecla()
                    if t is None:
                        break
                    if t == 13:
                        notas[arch] = nota
                        break
                    if t == 27:
                        break
                    if t == 8:
                        nota = nota[:-1]
                    elif 32 <= t < 127 or t in (225, 233, 237, 243, 250, 241):
                        nota += chr(t)
                continue
            if k in (ord("q"), ord("w"), ord("a"), ord("s")):
                j = "qwas".index(chr(k))
                lados[j] ^= 1
                continue
            nuevo, cur = editar(texto, cur, k)
            if nuevo != texto:
                probs = None                                   # ya no corresponde a lo que leyó el modelo
            texto = nuevo
        if hechos or descartar:
            guardar([e for e in etiquetas if e[0] not in descartar], revisadas, cantos, notas)
        if salir:
            break
    cv2.destroyAllWindows()
    guardar([e for e in etiquetas if e[0] not in descartar], revisadas, cantos, notas)
    if descartar:
        with open("datos/descartadas.txt", "a", encoding="utf-8") as f:
            f.write(chr(10).join(sorted(descartar)) + chr(10))
    print(f"{hechos} revisadas, {len(descartar)} descartadas. Siguiente: python entrenar.py --reales datos --validar")


if __name__ == "__main__":
    main()
