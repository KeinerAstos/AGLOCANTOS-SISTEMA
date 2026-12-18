"""Encuentra los renglones escritos a mano en una foto de hoja de cuaderno (cuadriculada o no).

No necesita subrayados ni que se marquen esquinas: aísla la tinta, quita espiral y rayas largas,
agrupa en renglones, los ordena por columna y de arriba abajo, y recorta cada uno.
"""
import cv2
import numpy as np

from lector import recortar

LADO = 1600


def _tinta(gris):
    """Máscara de tinta. Trabaja con el contraste RELATIVO al fondo (la sombra no cambia el resultado)
    y con un umbral distinto en cada zona de la hoja: donde la tinta es tenue (lápiz) lo baja, y donde no
    hay escritura lo sube para no confundir el ruido del papel con letra."""
    g = gris.astype(np.float32) + 1
    fondo = cv2.medianBlur(gris, 41).astype(np.float32) + 1
    d = np.clip((1 - g / fondo) * 255 * 1.6, 0, 255).astype(np.uint8)
    h, w = d.shape
    ty, tx = 8, 6
    u = np.zeros((ty, tx), np.float32)
    for i in range(ty):
        for j in range(tx):
            u[i, j] = np.percentile(d[i * h // ty:(i + 1) * h // ty, j * w // tx:(j + 1) * w // tx], 99.7)
    glob = float(np.percentile(d, 99.9))
    thr = np.where(u >= 40, np.clip(.45 * u, 20, max(24, .45 * glob)), 255).astype(np.float32)
    thr = cv2.resize(thr, (w, h), interpolation=cv2.INTER_NEAREST)
    thr = cv2.GaussianBlur(thr, (0, 0), min(h, w) / 30)           # sin escalones entre zonas
    thr = np.where(cv2.resize(u, (w, h), interpolation=cv2.INTER_NEAREST) >= 40, thr, 255)
    m = (d > thr).astype(np.uint8)
    n, et, st, _ = cv2.connectedComponentsWithStats(m)
    peq = np.zeros(n, bool)
    peq[1:] = st[1:, 4] < 14                                       # motas sueltas
    m[peq[et]] = 0
    return m * 255


def _limpiar(bn):
    h, w = bn.shape
    # rayas largas (márgenes, separadores): se quitan aunque la letra las toque
    for k in (cv2.getStructuringElement(cv2.MORPH_RECT, (int(w * .12), 1)),
              cv2.getStructuringElement(cv2.MORPH_RECT, (1, int(h * .07)))):
        rayas = cv2.morphologyEx(bn, cv2.MORPH_OPEN, k)
        bn = cv2.subtract(bn, cv2.dilate(rayas, np.ones((5, 5), np.uint8)))
    # espiral: varias manchas grandes alineadas en un borde lateral -> se quita toda la franja de ese lado
    n, et, st, _ = cv2.connectedComponentsWithStats(bn)
    gruesas = [i for i in range(1, n) if st[i, 2] > 45 and st[i, 3] > 25]
    izq = [i for i in gruesas if st[i, 0] + st[i, 2] < w * .18]
    der = [i for i in gruesas if st[i, 0] > w * .82]
    quitar = np.zeros(n, bool)
    if len(izq) >= 5:
        lim = min(max(st[i, 0] + st[i, 2] for i in izq) + 10, w * .16)
        quitar |= (st[:, 0] + st[:, 2]) <= lim
    if len(der) >= 5:
        lim = max(min(st[i, 0] for i in der) - 10, w * .84)
        quitar |= st[:, 0] >= lim
    quitar[0] = False
    bn[quitar[et]] = 0
    return bn


def _columnas(bn, ch):
    """Rangos de x de cada columna de texto, buscando franjas verticales vacías."""
    h, w = bn.shape
    perfil = cv2.GaussianBlur(bn.sum(axis=0).astype(np.float32).reshape(1, -1) / 255, (0, 1), 1).ravel()
    perfil = np.convolve(perfil, np.ones(int(ch * .6)) / int(ch * .6), "same")
    vacio = perfil < perfil.max() * .05
    cortes, i = [], 0
    while i < w:
        if vacio[i]:
            j = i
            while j < w and vacio[j]:
                j += 1
            if j - i >= ch * .9 and i > 0 and j < w:
                cortes.append((i + j) // 2)
            i = j
        else:
            i += 1
    lim = [0] + cortes + [w]
    cols = []

    def partir(a, b):
        """Si en medio de la columna hay un valle profundo (aunque no vacío), la parte en dos."""
        if b - a > ch * 12:
            suave = np.convolve(perfil[a:b], np.ones(int(ch * .8)) / int(ch * .8), "same")
            lo, hi = int((b - a) * .25), int((b - a) * .75)
            m = lo + int(np.argmin(suave[lo:hi]))
            if suave[m] < .3 * min(suave[:m].max(), suave[m:].max()):
                return partir(a, a + m) + partir(a + m, b)
        return [(a, b)]

    for a, b in zip(lim, lim[1:]):
        xs = np.nonzero(perfil[a:b] > perfil.max() * .06)[0]
        if len(xs) and bn[:, a:b].sum() > 255 * 400:
            cols += partir(a, b)
    return cols


def _angulo(bn, x0, x1, lo, hi, paso):
    """Ángulo (grados) que deja los renglones más horizontales: el que hace más 'picudo' el perfil."""
    h = bn.shape[0]
    sub = bn[:, x0:x1]
    centro = ((x1 - x0) / 2, h / 2)
    mejor = (-1.0, 0.0)
    for ang in np.arange(lo, hi + 1e-6, paso):
        r = cv2.warpAffine(sub, cv2.getRotationMatrix2D(centro, float(ang), 1.0), (x1 - x0, h), flags=cv2.INTER_NEAREST)
        p = cv2.GaussianBlur(r.sum(axis=1).astype(np.float32).reshape(-1, 1) / 255, (1, 0), 3)
        sc = float((p ** 2).sum())
        if sc > mejor[0]:
            mejor = (sc, float(ang))
    return mejor[1]


def _girar(bn, gris, M):
    h, w = bn.shape
    return (cv2.warpAffine(bn, M, (w, h), flags=cv2.INTER_NEAREST),
            cv2.warpAffine(gris, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE))


def _componer(M2, M1):
    """Aplica primero M1 y luego M2 (matrices 2x3)."""
    return (np.vstack([M2, [0, 0, 1]]) @ np.vstack([M1, [0, 0, 1]]))[:2]


def _lados_rectangulo(m, x, y, w, h):
    """Qué lados de un rectángulo dibujado a medias tienen raya: (largo1 arriba, largo2 abajo, ancho1 izq, ancho2 der)."""
    t = max(3, int(.2 * min(w, h)))
    caja = m[y:y + h, x:x + w] > 0
    arriba = caja[:t].any(axis=0).mean() >= .6
    abajo = caja[-t:].any(axis=0).mean() >= .6
    izq = caja[:, :t].any(axis=1).mean() >= .6
    der = caja[:, -t:].any(axis=1).mean() >= .6
    return arriba, abajo, izq, der


def cantos(bn, x1, y0, y1, ch):
    """Rayas de canteado a la derecha del texto de un renglón.
    Convención: raya horizontal = canto por el largo (largo1 arriba, largo2 abajo);
                raya vertical   = canto por el ancho (ancho1 izquierda, ancho2 derecha).
    Un rectángulo dibujado a medias marca solo los lados que tienen raya.
    Devuelve (largo1, largo2, ancho1, ancho2, caja) con 0/1; caja = zona mirada (x0, y0, x1, y1)."""
    h, w = bn.shape
    xa, xb = int(x1 + .8 * ch), int(min(w, x1 + 10 * ch))
    ya, yb = max(0, int(y0 - .25 * ch)), min(h, int(y1 + .25 * ch))
    cero = (0, 0, 0, 0, (xa, ya, xb, yb))
    if xb - xa < ch or yb - ya < ch * .5:
        return cero
    zona = bn[ya:yb, xa:xb]
    n, et, st, _ = cv2.connectedComponentsWithStats(zona)
    comps = sorted((st[i] for i in range(1, n) if st[i, 4] >= 12), key=lambda c: c[0])
    V, H, lados = [], [], [0, 0, 0, 0]
    tinta = zona > 0
    for x, y, cw, chh, area in comps:
        rectangulo = cw >= .6 * ch and chh >= .6 * ch and area / (cw * chh) < .45
        cifra = area >= 80 and chh >= .5 * ch and cw < 2 * ch and chh / max(cw, 1) < 2.2 and cw / max(chh, 1) < 2.2
        if cifra and not rectangulo:
            break                                         # empieza otro texto: ya no son rayas de canto
        if rectangulo:
            for k, hay in enumerate(_lados_rectangulo(tinta, x, y, cw, chh)):
                lados[k] |= int(hay)
        elif chh >= .45 * ch and chh / max(cw, 1) >= 2.2:
            V.append(x)
        elif cw >= .45 * ch and cw / max(chh, 1) >= 2.2:
            H.append(y)
    for k, _ in enumerate(sorted(V)[:2]):
        lados[2 + k] = 1
    for k, _ in enumerate(sorted(H)[:2]):
        lados[k] = 1
    return (*lados, (xa, ya, xb, yb))


def _es_texto(sub, ch):
    """¿Hay algo parecido a cifras en esta franja, o solo rayas sueltas?"""
    n, _, st, _ = cv2.connectedComponentsWithStats(sub)
    return sum(1 for i in range(1, n) if st[i, 4] >= 60 and .5 * ch <= st[i, 3] <= 2.2 * ch and st[i, 2] < 2 * ch) >= 3


def encontrar(img, une_fn=None, forzar_union=False):
    """Devuelve (gris_escalado, renglones). Cada renglón trae su columna, caja y la hoja enderezada
    de su columna ('gris') para recortarlo."""
    esc = min(1.0, LADO / max(img.shape[:2]))
    gris = cv2.cvtColor(cv2.resize(img, None, fx=esc, fy=esc, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    h, w = gris.shape
    bn = _limpiar(_tinta(gris))
    n, et, st, _ = cv2.connectedComponentsWithStats(bn)
    alturas = [st[i, 3] for i in range(1, n) if 15 <= st[i, 3] <= 90 and st[i, 4] >= 25]
    if len(alturas) < 5:
        return gris, []
    ch = float(np.median(alturas))                        # altura típica de un dígito
    renglones = []
    M0 = cv2.getRotationMatrix2D((w / 2, h / 2), _angulo(bn, 0, w, -8, 8, .5), 1.0)
    bn0, gris0 = _girar(bn, gris, M0)
    for c, (a, b) in enumerate(_columnas(bn0, ch)):
        a, b = max(0, a - 15), min(w, b + 15)
        M1 = cv2.getRotationMatrix2D(((a + b) / 2, h / 2), _angulo(bn0, a, b, -2, 2, .5), 1.0)
        M = _componer(M1, M0)
        Mi = cv2.invertAffineTransform(M)
        bn_c, gris_c = _girar(bn0, gris0, M1)
        sub = bn_c[:, a:b]
        perfil = cv2.GaussianBlur(sub.sum(axis=1).astype(np.float32).reshape(-1, 1) / 255, (1, 0), ch * .2).ravel()
        activo = perfil > max(perfil.max() * .1, 2.0)
        activo = cv2.morphologyEx(activo.astype(np.uint8), cv2.MORPH_CLOSE,
                                  np.ones((int(ch * .35) | 1, 1), np.uint8)).ravel().astype(bool)
        y = 0
        while y < h:
            if not activo[y]:
                y += 1
                continue
            y0 = y
            while y < h and activo[y]:
                y += 1
            segmentos = [(y0, y)]
            if y - y0 > 1.9 * ch:                         # varios renglones pegados: cortar en valles
                k = max(2, round((y - y0 - ch) / (1.25 * ch)) + 1)
                cs, paso = [], (y - y0) / k
                for q in range(1, k):
                    m = y0 + int(q * paso)
                    lo, hi = int(m - ch * .45), int(m + ch * .45)
                    cs.append(lo + int(np.argmin(perfil[lo:hi])))
                lim = [y0] + cs + [y]
                segmentos = list(zip(lim, lim[1:]))
            for s0, s1 in segmentos:
                ys, xs = np.nonzero(sub[s0:s1])
                if len(xs) < 60 or np.ptp(xs) < ch * 2.6:
                    continue
                if not _es_texto(sub[s0:s1], ch):          # solo rayas (columna de cantos): no es un renglón
                    continue
                xs = xs + a
                ys = ys + s0
                x0, x1 = int(np.percentile(xs, 1)), int(np.percentile(xs, 99))
                if len(xs) / ((np.ptp(xs) + 1) * (np.ptp(ys) + 1)) > .33:      # mancha sólida (espiral), no escritura
                    continue
                cy = float(np.median(ys))
                esquinas = np.float32([[x0, s0, 1], [x1, s0, 1], [x1, s1, 1], [x0, s1, 1]]) @ Mi.T
                l1, l2, a1, a2, zona = cantos(bn_c, x1, s0, s1, ch)
                renglones.append(dict(col=c, x0=x0, x1=x1, y0=s0, y1=s1, cy=cy, ch=ch, gris=gris_c,
                                      cantos=(l1, l2, a1, a2), zona_cantos=zona, bn=bn_c, Mi=Mi,
                                      poli=esquinas.astype(np.int32), cyo=float(esquinas[:, 1].mean())))
    _agregar_cantidad_del_margen(renglones)
    if une_fn is not None or forzar_union:
        _unir_cantidad_con_medida(gris, renglones, une_fn, forzar_union)
    if forzar_union:
        _extender_a_la_izquierda(renglones)
    return gris, renglones


def _unir_cantidad_con_medida(gris, renglones, une_fn, forzar=False):
    ancho_a, brecha_max, dy_max, ancho_b = (24, 24, 1.0, 3) if forzar else (11, 9, .8, 6)
    """Hojas tipo "2 Piezas   de   103,6 x 9": el hueco entre "Piezas" y la medida parte la línea en dos columnas.
    Se junta el trozo corto de la izquierda (cantidad + palabra) con la medida de su derecha en un solo renglón.
    Solo se hace si es el estilo de la hoja (al menos 3 pares y 30 % de los renglones), para no unir hojas de dos columnas."""
    pares = []
    for b in renglones:
        ch = b["ch"]
        mejor = None
        for a in renglones:
            if a is b or a["col"] >= b["col"]:
                continue
            if abs(a["cyo"] - b["cyo"]) > dy_max * ch or a["x1"] > b["x0"] + ch:
                continue
            brecha = b["x0"] - a["x1"]
            if (a["x1"] - a["x0"]) <= ancho_a * ch and brecha <= brecha_max * ch and (b["x1"] - b["x0"]) >= ancho_b * ch:
                if mejor is None or brecha < b["x0"] - mejor["x1"]:
                    mejor = a
        if mejor is not None:
            pares.append((mejor, b))
    if len(pares) < 3 or len(pares) < .3 * len(renglones):
        return
    if forzar:                                            # hoja marcada como estilo "N Piezas de A x B"
        quitar = set()
        for a, b in pares:
            if id(a) not in quitar:
                b["x0"] = min(b["x0"], a["x0"])
                b["unido"] = True
                quitar.add(id(a))
        renglones[:] = [r for r in renglones if id(r) not in quitar]
        return
    # la unión debe leerse como UNA medida (un solo "x"): en una hoja de dos columnas completas daría dos medidas pegadas
    buenas = 0
    for a, b in pares:
        b2 = dict(b)
        b2["x0"] = min(b["x0"], a["x0"])
        buenas += bool(une_fn(recortar_renglon(gris, b2)))
    if buenas < .7 * len(pares):
        return
    quitar = set()
    for a, b in pares:
        if id(a) in quitar or a.get("unido"):
            continue
        b["x0"] = min(b["x0"], a["x0"])
        b["unido"] = True
        quitar.add(id(a))
    renglones[:] = [r for r in renglones if id(r) not in quitar]


GAP_EXT = 9


def _extender_a_la_izquierda(renglones):
    """Hojas "N Piezas de A x B" donde la parte izquierda ("2 Piezas de") no se detectó como renglón: se amplía la medida
    hacia la izquierda mientras haya tinta del mismo renglón (huecos de hasta 5 alturas de dígito) y se quitan los trocitos sueltos."""
    for r in renglones:
        ch = r["ch"]
        x0 = r["x0"]
        if any(a is not r and abs(a["cyo"] - r["cyo"]) < .9 * ch and a["x1"] <= x0 + ch and (a["x1"] - a["x0"]) > 11 * ch
               for a in renglones):
            continue                                  # a la izquierda hay un renglón completo (hoja de dos columnas)
        lo = max(0, int(x0 - 22 * ch))
        zona = r["bn"][r["y0"]:r["y1"], lo:max(lo, x0 - 2)]
        if zona.size == 0:
            continue
        n, _, st, _ = cv2.connectedComponentsWithStats(zona)
        cy = r["cy"] - r["y0"]
        piezas = sorted([(st[i, 0], st[i, 0] + st[i, 2]) for i in range(1, n)
                         if .25 * ch <= st[i, 3] <= 2.2 * ch and st[i, 4] >= 12 and abs(st[i, 1] + st[i, 3] / 2 - cy) <= .9 * ch],
                        key=lambda t: -t[1])
        borde = x0 - lo
        izq = None
        for a, b in piezas:
            if borde - b > GAP_EXT * ch:
                break
            izq = a if izq is None else min(izq, a)
            borde = min(borde, a)
        if izq is not None and izq + lo < x0 - 1.5 * ch:
            r["x0"] = int(izq + lo - .25 * ch)
            r["absorbe"] = True
    quitar = set()
    for a in renglones:
        for b in renglones:
            if a is b or not b.get("absorbe"):
                continue
            if abs(a["cyo"] - b["cyo"]) < .9 * b["ch"] and a["x0"] >= b["x0"] - 1.5 * b["ch"] and a["x1"] <= b["x1"] + b["ch"] and (a["x1"] - a["x0"]) < (b["x1"] - b["x0"]):
                quitar.add(id(a))
                break
    renglones[:] = [r for r in renglones if id(r) not in quitar]


def _unir_columnas_pegadas(renglones):
    """A veces la medida y su "= 2" quedan en columnas distintas aunque están pegadas en el mismo renglón: se unen."""
    unidos = True
    while unidos:
        unidos = False
        for r in renglones:
            for q in renglones:
                if q is r or q["col"] <= r["col"] or q.get("unido"):
                    continue
                ch = r["ch"]
                hueco = q["x0"] - r["x1"]
                if abs(q["cyo"] - r["cyo"]) < .6 * ch and -ch <= hueco <= 3.0 * ch and q["x1"] > r["x1"]:
                    r["x1"] = q["x1"]
                    r["y0"], r["y1"] = min(r["y0"], q["y0"]), max(r["y1"], q["y1"])
                    l1, l2, a1, a2, zona = cantos(r["bn"], r["x1"], r["y0"], r["y1"], ch)
                    r["cantos"], r["zona_cantos"] = (l1, l2, a1, a2), zona
                    r["poli"] = (np.float32([[r["x0"], r["y0"], 1], [r["x1"], r["y0"], 1], [r["x1"], r["y1"], 1], [r["x0"], r["y1"], 1]])
                                 @ r["Mi"].T).astype(np.int32)
                    r["unido"] = True
                    renglones.remove(q)
                    unidos = True
                    break
            if unidos:
                break


def _agregar_cantidad_del_margen(renglones):
    """Muchas hojas llevan la cantidad aparte, en el margen izquierdo ("2   de 75 x 45"). Esa cantidad queda fuera del
    renglón; aquí se amplía el renglón hacia la izquierda para incluirla. Para no confundirla con manchas del borde,
    solo se acepta si varios renglones de la hoja tienen su cantidad en la misma columna (a una distancia parecida)."""
    originales = [(r["col"], r["cyo"], r["x0"], r["x1"]) for r in renglones]
    candidatos = []                                   # (renglón, x izquierda del grupo de dígitos, ancho de la hoja)
    for r in renglones:
        ch = r["ch"]
        if any(c2 != r["col"] and abs(cy2 - r["cyo"]) < ch and x1b > r["x0"] - 9 * ch and x1b - x0b > 8 * ch
               for c2, cy2, x0b, x1b in originales):
            continue                                  # hay texto de otra columna a la izquierda: no es una cantidad
        x0 = r["x0"]
        lo = max(0, int(x0 - 9 * ch))
        zona = r["bn"][r["y0"]:r["y1"], lo:max(lo, x0 - 2)]
        if zona.size == 0:
            continue
        n, _, st, _ = cv2.connectedComponentsWithStats(zona)
        cy = r["cy"] - r["y0"]
        bien = [i for i in range(1, n)
                if .5 * ch <= st[i, 3] <= 1.9 * ch and st[i, 2] <= 1.6 * ch and st[i, 4] >= 30
                and abs(st[i, 1] + st[i, 3] / 2 - cy) <= .7 * ch]
        if not bien:
            continue
        bien.sort(key=lambda i: -(st[i, 0] + st[i, 2]))
        primero = bien[0]
        if (x0 - lo) - (st[primero, 0] + st[primero, 2]) > 6.0 * ch:
            continue
        izq, usados = st[primero, 0], 1
        for i in bien[1:]:
            if izq - (st[i, 0] + st[i, 2]) <= 1.3 * ch and usados < 3:
                izq, usados = min(izq, st[i, 0]), usados + 1
        izq += lo
        if izq < 0.05 * r["bn"].shape[1]:             # pegado al borde de la foto: mesa, sombra...
            continue
        candidatos.append((r, izq))
    # la cantidad de una hoja ordenada cae siempre en la misma columna: se exige que varios coincidan
    por_col = {}
    for r, izq in candidatos:
        por_col.setdefault(r["col"], []).append((r, izq))
    for c, lista in por_col.items():
        total = sum(1 for r in renglones if r["col"] == c)
        if len(lista) < 3 or len(lista) < .3 * total:
            continue
        med = float(np.median([izq for _, izq in lista]))
        for r, izq in lista:
            if abs(izq - med) <= 2.5 * r["ch"]:
                r["x0"] = int(izq - .25 * r["ch"])
                r["absorbe"] = True


def recortar_renglon(gris, r, crudo=False):
    """Recorte enderezado del renglón, ya normalizado al tamaño de entrada del modelo (ALTO x ANCHO)."""
    alto = 2.0 * r["ch"]
    ancho = max(6 * alto, (r["x1"] - r["x0"]) * 1.12 + .3 * alto)
    xs, ys = r["x0"] - .15 * alto, r["cy"] - alto / 2
    M = np.float32([[1, 0, -xs], [0, 1, -ys]])
    rec = cv2.warpAffine(r["gris"], M, (int(ancho), int(alto)), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    rec = cv2.resize(rec, (int(ancho * 100 / alto), 100), interpolation=cv2.INTER_CUBIC)
    return rec if crudo else recortar.normalizar(rec)


def recortar_contexto(gris, r, ancho_salida=1100):
    """Vista amplia del renglón (más margen a los lados y renglones vecinos), solo para que una persona vea la foto."""
    alto = 2.0 * r["ch"]
    H = 3.2 * alto
    ancho = max(9 * alto, (r["x1"] - r["x0"]) + 5 * alto)
    M = np.float32([[1, 0, -(r["x0"] - 1.5 * alto)], [0, 1, -(r["cy"] - H / 2)]])
    rec = cv2.warpAffine(r["gris"], M, (int(ancho), int(H)), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    f = ancho_salida / rec.shape[1]
    rec = cv2.resize(rec, (ancho_salida, max(1, int(rec.shape[0] * f))), interpolation=cv2.INTER_AREA)
    # marca de dónde empieza/termina el recorte que ve el modelo
    x_a, x_b = int(1.35 * alto * f), int((1.35 * alto + max(6 * alto, (r["x1"] - r["x0"]) * 1.12 + .3 * alto)) * f)
    rec = cv2.cvtColor(rec, cv2.COLOR_GRAY2BGR)
    for x in (x_a, min(x_b, rec.shape[1] - 2)):
        cv2.line(rec, (x, 0), (x, rec.shape[0]), (0, 120, 255), 1)
    return rec


def recortar_color(img, r, alto_salida=110):
    """El renglón como se ve en la foto (a color, enderezado y con algo de margen), para que una persona lo compare
    con lo leído. Sale de la foto a resolución completa; incluye la zona de las rayas de canto. No lo usa el modelo."""
    esc = min(1.0, LADO / max(img.shape[:2]))
    ch = r["ch"]
    M = _componer(cv2.invertAffineTransform(r["Mi"]), np.float32([[esc, 0, 0], [0, esc, 0]]))   # foto -> enderezada
    alto = 2.8 * ch
    xa = r["x0"] - .6 * ch
    xb = max(r["x1"] + 1.5 * ch, min(r["zona_cantos"][2], r["x1"] + 6 * ch))
    xb = min(xb, r["gris"].shape[1])
    ya = r["cy"] - alto / 2
    f = alto_salida / alto
    A = _componer(np.float32([[f, 0, -xa * f], [0, f, -ya * f]]), M)
    return cv2.warpAffine(img, A, (max(1, int((xb - xa) * f)), alto_salida), flags=cv2.INTER_AREA if f < 1 else cv2.INTER_LINEAR,
                          borderMode=cv2.BORDER_REPLICATE)


def dibujar(gris, renglones):
    vista = cv2.cvtColor(gris, cv2.COLOR_GRAY2BGR)
    for i, r in enumerate(renglones):
        cv2.polylines(vista, [r["poli"]], True, (0, 0, 255), 1)
        cv2.putText(vista, str(i), (max(0, int(r["poli"][:, 0].min()) - 32), int(r["cyo"]) + 6),
                    cv2.FONT_HERSHEY_SIMPLEX, .6, (255, 0, 0), 2)
    return vista


def recorte_cantos(r, alto=80, max_ancho=700):
    """Imagen de la zona a la derecha del texto donde se miran las rayas de canto (para revisarla)."""
    xa, ya, xb, yb = r["zona_cantos"]
    x0 = max(0, int(r["x1"] - 2 * r["ch"]))
    zona = r["gris"][max(0, ya - 4):yb + 4, x0:max(x0 + 10, xb)]
    zona = cv2.resize(zona, (min(max_ancho, max(40, int(zona.shape[1] * alto / max(zona.shape[0], 1)))), alto))
    return zona


def leer_hoja(img, une_fn=None, forzar_union=False):
    gris, renglones = encontrar(img, une_fn, forzar_union)
    return gris, renglones, [recortar_renglon(gris, r) for r in renglones]


def es_estilo_piezas(img, une_fn):
    """¿La hoja es del estilo "N Piezas de A x B"? Al unir/extender hacia la izquierda, al menos la mitad de los renglones absorben
    un bloque largo de texto (>= 7 alturas de dígito) y los renglones unidos se leen como UNA medida (une_fn): así no se
    confunde con hojas de dos columnas de medidas completas."""
    _, base = encontrar(img)
    if len(base) < 5:
        return False
    previos = {(r["col"], round(r["cyo"])): r["x0"] for r in base}
    gris, forzada = encontrar(img, None, True)
    ext, buenos, total = [], 0, 0
    for r in forzada:
        if r.get("absorbe") or r.get("unido"):
            cand = [x0 for (c, cy), x0 in previos.items() if abs(cy - r["cyo"]) < r["ch"] * .9 and x0 >= r["x0"] - 2]
            if cand:
                ext.append((max(cand) - r["x0"]) / r["ch"])
                total += 1
                buenos += bool(une_fn(recortar_renglon(gris, r)))
    return (len(forzada) >= 5 and len(ext) >= .5 * len(forzada) and float(np.median(ext)) >= 7
            and total > 0 and buenos >= .6 * total)
