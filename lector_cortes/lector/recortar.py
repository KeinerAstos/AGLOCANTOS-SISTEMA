"""Endereza una columna de la hoja y la corta en renglones."""
import cv2
import numpy as np

from lector.modelo import ALTO, ANCHO

ANCHO_COLUMNA = 600  # ancho al que se endereza cada columna (método de subrayados)


def enderezar(img, puntos):
    """puntos: arriba-izq, arriba-der, abajo-der, abajo-izq."""
    p = np.float32(puntos)
    w = max(np.linalg.norm(p[1] - p[0]), np.linalg.norm(p[2] - p[3]))
    h = max(np.linalg.norm(p[3] - p[0]), np.linalg.norm(p[2] - p[1]))
    alto = int(ANCHO_COLUMNA * h / w)
    M = cv2.getPerspectiveTransform(p, np.float32([[0, 0], [ANCHO_COLUMNA, 0], [ANCHO_COLUMNA, alto], [0, alto]]))
    return cv2.warpPerspective(img, M, (ANCHO_COLUMNA, alto), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def tinta(gris):
    """Deja en blanco los trazos a lápiz y en negro el papel y la cuadrícula."""
    fondo = cv2.medianBlur(gris, 31)
    dif = cv2.subtract(fondo, gris)
    _, bn = cv2.threshold(dif, 35, 255, cv2.THRESH_BINARY)
    return bn


def nivelar(gris):
    """Usa los subrayados (que deberían ser horizontales) para quitar la inclinación,
    que puede cambiar de arriba a abajo de la hoja."""
    bn = tinta(gris)
    rayas = cv2.morphologyEx(bn, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (25, 1)))
    rayas = cv2.dilate(rayas, np.ones((3, 7), np.uint8))
    n, etiquetas, st, _ = cv2.connectedComponentsWithStats(rayas)
    ys, ms = [], []
    for i in range(1, n):
        if st[i, 2] < 70:
            continue
        y, x = np.nonzero(etiquetas == i)
        m = np.polyfit(x, y, 1)[0]
        if abs(m) < 0.2:
            ys.append(y.mean())
            ms.append(m)
    if len(ms) < 4:
        return gris
    # pendiente en función de la altura, repitiendo sin los valores atípicos
    ys, ms = np.array(ys), np.array(ms)
    buenos = np.ones(len(ms), bool)
    for _ in range(3):
        ajuste = np.polyfit(ys[buenos], ms[buenos], 1)
        buenos = np.abs(ms - np.polyval(ajuste, ys)) < 0.03
        if buenos.sum() < 3:
            return gris
    h, w = gris.shape
    xx, yy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    pend = np.polyval(ajuste, yy).astype(np.float32)
    return cv2.remap(gris, xx, yy + pend * (xx - w / 2), cv2.INTER_LINEAR,
                     borderMode=cv2.BORDER_REPLICATE)


def renglones(columna):
    """Devuelve los recortes de cada renglón, en gris, de arriba abajo."""
    gris = nivelar(cv2.cvtColor(columna, cv2.COLOR_BGR2GRAY))
    bn = tinta(gris)
    rayas = cv2.morphologyEx(bn, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (45, 1)))
    sin_rayas = cv2.subtract(bn, cv2.dilate(rayas, np.ones((7, 1), np.uint8)))
    n, etiquetas, st, _ = cv2.connectedComponentsWithStats(sin_rayas)
    buenos = [i for i in range(1, n) if 28 <= st[i, 3] <= 130 and st[i, 4] >= 60 and st[i, 2] < 200]
    if not buenos:
        return []
    alto = float(np.median(st[buenos, 3]))
    # cuánta escritura hay en cada altura: cada renglón es un pico
    perfil = np.isin(etiquetas, buenos)[:, :int(columna.shape[1] * 0.93)].sum(axis=1).astype(np.float32)
    perfil = cv2.GaussianBlur(perfil.reshape(-1, 1), (1, 0), alto * 0.25).ravel()
    picos = []
    for y in np.argsort(perfil)[::-1]:
        if perfil[y] < perfil.max() * 0.12:
            break
        if all(abs(y - p) > alto * 1.2 for p in picos):
            picos.append(int(y))
    h = int(alto * 1.6)
    gris_ext = cv2.copyMakeBorder(gris, h, h, 0, 0, cv2.BORDER_REPLICATE)
    return [gris_ext[p + h - h // 2: p + h + h // 2] for p in sorted(picos)]


def suprimir_tenue(img, corte=90):
    """La cuadrícula del cuaderno sale mucho más tenue que la tinta: lo que está por debajo de 'corte'
    (0-255) se apaga y el resto se reestira."""
    f = np.clip((img.astype(np.float32) - corte) * 255.0 / (255 - corte), 0, 255)
    return f.astype(np.uint8)


def normalizar(rec, alto=ALTO, ancho=ANCHO):
    """Tamaño fijo, tinta clara sobre fondo negro, valores 0-255, con la cuadrícula apagada."""
    fondo = cv2.medianBlur(rec, 21)
    dif = cv2.subtract(fondo, rec)
    tope = max(float(np.percentile(dif, 99)), 25.0)
    dif = cv2.convertScaleAbs(dif, alpha=255 / tope)
    return suprimir_tenue(cv2.resize(dif, (ancho, alto), interpolation=cv2.INTER_AREA))


def detectar_columnas(img, max_lado=1600):
    """Busca columnas de la hoja a partir de los subrayados. Devuelve una lista de
    [arr-izq, arr-der, abj-der, abj-izq] en coordenadas de la foto, o [] si no encuentra.
    Es una heurística: si falla, se marcan las esquinas a mano."""
    esc = min(1.0, max_lado / max(img.shape[:2]))
    gris = cv2.cvtColor(cv2.resize(img, None, fx=esc, fy=esc, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    h, w = gris.shape
    rayas = cv2.morphologyEx(tinta(gris), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (int(w * .03) | 1, 1)))
    n, _, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(rayas, np.ones((3, 5), np.uint8)))
    cajas = [st[i] for i in range(1, n) if st[i, 3] < h * .02 and st[i, 2] > w * .03]
    if len(cajas) < 3:
        return []
    cubierto = np.zeros(w, np.uint8)
    for x, y, ancho, alto, _ in cajas:
        cubierto[x:x + ancho] = 1
    cubierto = cv2.dilate(cubierto.reshape(1, -1), np.ones((1, int(w * .04) | 1), np.uint8)).ravel()
    n, et = cv2.connectedComponents(cubierto.reshape(1, -1))
    columnas = []
    for k in range(1, n):
        xs = np.nonzero(et[0] == k)[0]
        dentro = [c for c in cajas if xs[0] <= c[0] + c[2] / 2 <= xs[-1]]
        if len(dentro) < 3:
            continue
        ys = np.sort([c[1] for c in dentro])
        paso = float(np.median(np.diff(ys))) if len(ys) > 1 else h * .05
        x0, x1 = xs[0] - w * .02, xs[-1] + w * .02 + paso * .5
        y0, y1 = ys[0] - paso * 1.2, ys[-1] + paso * .6
        x0, x1, y0, y1 = max(0, x0), min(w - 1, x1), max(0, y0), min(h - 1, y1)
        if x1 - x0 > w * .1:
            columnas.append([[x0 / esc, y0 / esc], [x1 / esc, y0 / esc], [x1 / esc, y1 / esc], [x0 / esc, y1 / esc]])
    return columnas
