"""Genera renglones falsos "a mano" para entrenar, sin necesidad de fotos."""
import random
import re
from pathlib import Path

import cv2
import numpy as np

from lector.recortar import normalizar

# Cada carácter es una o varias formas de trazarlo, en una caja de ancho 1 y alto 1.6
def arco(cx, cy, rx, ry, a0, a1, n=14):
    t = np.radians(np.linspace(a0, a1, n))
    return list(zip(cx + rx * np.cos(t), cy + ry * np.sin(t)))

FORMAS = {
    "0": [[arco(.5, .8, .45, .75, -90, 270)],
          [arco(.5, 1.05, .45, .48, -90, 270)]],
    "1": [[[(.15, .45), (.6, .05), (.55, 1.55)], [(.15, 1.55), (.95, 1.52)]],
          [[(0, .85), (.75, .05), (.55, 1.5)], [(0, 1.52), (.8, 1.45)]],
          [[(.05, .65), (.8, .1), (.6, 1.5)], [(.05, 1.45), (.95, 1.5)]],
          [[(0, .6), (.85, .1), (.55, 1.45), (0, 1.5)]],
          [[(.2, .4), (.6, .05), (.55, 1.55)]], [[(.55, .05), (.5, 1.55)]],
          [[(.2, .1), (.8, .1)], [(.6, .1), (.5, 1.3)] + arco(.3, 1.3, .2, .25, 0, 160)]],
    "2": [[arco(.5, .45, .42, .4, 180, 380) + [(.05, 1.55), (.95, 1.5)]],
          [[(.1, .15), (.9, .08), (.08, 1.5), (.95, 1.48)]]],
    "3": [[arco(.45, .42, .4, .38, 200, 450) + arco(.45, 1.17, .45, .38, 270, 510)],
          [[(.1, .08), (.9, .08), (.4, .65)] + arco(.45, 1.1, .45, .45, 270, 500)]],
    "4": [[[(.6, .05), (.05, 1.05), (.95, 1.02)], [(.7, .55), (.65, 1.55)]],
          [[(.2, .15), (.05, .75), (.3, .95), (.9, .75)], [(.9, .05), (.55, 1.55)]],
          [[(.15, .2), (.1, .8), (.45, .95), (.85, .8)], [(.85, .1), (.6, 1.55)]],
          [[(.2, .1), (.12, .85), (.9, .8)], [(.75, .1), (.68, 1.55)]]],
    "5": [[[(.85, .08), (.2, .08), (.15, .7)] + arco(.45, 1.1, .45, .45, 240, 500)],
          [arco(.55, .45, .4, .38, -20, -270) + arco(.45, 1.17, .42, .38, 270, 510)]],
    "6": [[[(.8, .05), (.3, .6), (.1, 1.1)] + arco(.5, 1.12, .4, .42, 180, 540)]],
    "7": [[[(.05, .1), (.95, .08), (.35, 1.55)]],
          [[(.05, .1), (.95, .08), (.4, 1.55)], [(.3, .85), (.9, .8)]]],
    "8": [[arco(.5, .42, .36, .37, 90, 450) + arco(.5, 1.17, .44, .38, -90, 270)]],
    "9": [[arco(.48, .47, .4, .42, 0, 360) + [(.85, .9), (.65, 1.55)]],
          [arco(.48, .47, .4, .42, 0, 360) + [(.88, 1.55)]]],
    "x": [[[(.05, .5), (.95, 1.45)], [(.92, .5), (.08, 1.45)]]],
    "=": [[[(.05, .55), (.95, .5)], [(.08, .95), (.9, .98)]],
          [[(.1, .6), (.9, .62)], [(.05, 1.0), (.85, .93)]]],
    ")": [[arco(0, .8, .7, .95, -65, 65)], [arco(-.1, .8, .8, .95, -55, 55)]],
    "-": [[[(.05, .8), (.8, .78)]], [[(0, .82), (.7, .8)]], [[(.1, .55), (.7, .52)]], [[(.15, .6), (.6, .6)]], [[(.1, .5), (.8, .55)]]],
    " ": [[]],
    "e": [[[(.08, 1.1), (.92, 1.1)] + arco(.5, 1.1, .42, .4, 0, -300)[1:]]],
    "½": [[[(.05, .15), (.2, .02), (.2, .62)], [(.15, 1.0), (.55, .02)],
           [(.5, .95), (.65, .85), (.85, .95), (.5, 1.5), (.95, 1.5)]]],
    ">": [[[(0, .85), (1.1, .8)], [(.75, .55), (1.1, .82), (.72, 1.08)]],
          [[(0, .8), (1.0, .85)], [(.7, .5), (1.05, .85), (.7, 1.1)]]],
    ",": [[[(.45, 1.35), (.3, 1.75)]], [[(.5, 1.3), (.4, 1.55), (.2, 1.8)]]],
    ".": [[[(.4, .75), (.55, .8)]], [[(.4, 1.4), (.55, 1.45)]]],
    "f": [[[(.9, .1), (.6, .1), (.45, .5), (.3, 1.55)], [(.05, .65), (.85, .62)]]],
    "o": [[arco(.5, 1.1, .42, .42, -90, 270)]],
    "n": [[[(.1, .7), (.1, 1.5)], [(.1, .95)] + arco(.5, 1.0, .4, .32, 180, 360) + [(.9, 1.5)]]],
    "d": [[arco(.45, 1.12, .4, .4, 0, 360), [(.85, .05), (.85, 1.5)]]],
    "s": [[arco(.5, .93, .38, .26, -20, -270) + arco(.5, 1.34, .38, .2, 270, 510)]],
}
ANCHOS = {" ": .9, "-": .55, "e": .75, "½": 1.0, ".": .25, ",": .3, "=": .75, ")": .4, ">": 1.0, "1": .65, "x": 1.0}


_MNIST = None
_HASY = None


def _simbolos_hasy():
    """Símbolos manuscritos reales (HASYv2): x, -, >, punto a media altura y más dígitos. {} si no está recursos/hasy_simbolos.pkl."""
    global _HASY
    if _HASY is None:
        ruta = Path(__file__).resolve().parent.parent / "recursos" / "hasy_simbolos.pkl"
        _HASY = {}
        if ruta.exists():
            import pickle
            _HASY = pickle.load(open(ruta, "rb"))
    return _HASY


# alto del símbolo (en unidades u) y desplazamiento vertical respecto a la línea de los dígitos
_TAM_SIMBOLO = {"x": (1.35, .2), "-": (None, .85), ">": (1.2, .25), ".": (.3, 1.2)}


def _digitos_mnist():
    """Dígitos manuscritos reales (MNIST) recortados a su caja. None si no está recursos/mnist/mnist.npz."""
    global _MNIST
    if _MNIST is None:
        ruta = Path(__file__).resolve().parent.parent / "recursos" / "mnist" / "mnist.npz"
        _MNIST = {}
        if ruta.exists():
            d = np.load(ruta)
            x, y = d["x"], d["y"]
            for k in range(10):
                lista = []
                for im in x[y == k][:3000]:
                    ys, xs = np.nonzero(im > 40)
                    lista.append(im[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
                _MNIST[str(k)] = lista
    return _MNIST


_QMNIST = None


def _escritores_qmnist():
    """Dígitos reales agrupados por escritor (QMNIST/NIST): [{"0": [img...], ...}, ...]. [] si no está
    recursos/qmnist_escritores.pkl (se crea con herramientas/preparar_qmnist.py)."""
    global _QMNIST
    if _QMNIST is None:
        ruta = Path(__file__).resolve().parent.parent / "recursos" / "qmnist_escritores.pkl"
        _QMNIST = []
        if ruta.exists():
            import pickle
            _QMNIST = list(pickle.load(open(ruta, "rb")).values())
    return _QMNIST


def texto_al_azar():
    if random.random() < .05:
        return "fondos"
    cantidad = random.choice("12121212345678" if random.random() < .9 else ["10", "11", "12", "15"])
    sep = "," if random.random() < .2 else "."        # algunos escriben 36,8 en vez de 36.8

    def medida():
        v = str(random.choice([random.randint(10, 99), random.randint(100, 260), random.randint(200, 244)]))
        if random.random() < .3:
            v += sep + str(random.randint(0, 9))
        elif random.random() < .03:
            v = f"{random.randint(1, 2)}{sep}0{random.randint(1, 9)}"
        return v

    estilo = random.random()
    if estilo < .20:
        return f"{cantidad}={medida()}x{medida()}"        # 2=201.5x14
    if estilo < .38:
        return f"{cantidad}){medida()}x{medida()}"        # 2)201.5x14
    if estilo < .51:
        return f"{cantidad}-{medida()}x{medida()}"        # 2-201.5x14
    if estilo < .59:
        return f"{cantidad} {medida()}x{medida()}"        # 2 201.5x14  (solo un espacio como separador)
    if estilo < .69:
        return f"{medida()}x{medida()}={cantidad}"        # 130x57=1
    if estilo < .77:
        return f"{medida()}x{medida()}>{cantidad}"        # 130x57->1
    if estilo < .81:
        return f"{medida()}x{medida()}-{cantidad}"        # 130x57-1
    if estilo < .85:
        return f"{medida()}x{medida()} {cantidad}"        # 130x57 1
    if estilo < .95:
        return f"{cantidad}de{medida()}x{medida()}"       # 2 (Tablas) de 72 x 32
    if estilo < .975:
        return f"{medida()}x{medida()}"                   # sin cantidad
    return f"x{medida()}" if random.random() < .6 else f"{medida()}x"   # solo una medida (x37 / 37x)


def renglon(texto=None):
    texto = texto or texto_al_azar()
    dibujo = re.sub(r"\.5(?!\d)", lambda m: "½" if random.random() < .12 else ".5", texto)   # el medio a veces es una fracción
    m_de = re.match(r"^(\d+)de", dibujo)
    if m_de and random.random() < .6:        # "2 Tablas de 72 x 32": la palabra se dibuja pero no forma parte de la etiqueta
        palabra = "".join(random.choice("fondes") for _ in range(random.randint(3, 7)))
        resto = dibujo[len(m_de.group(1)):]                  # "de72x32"
        dibujo = m_de.group(1) + " " + palabra + (" " if random.random() < .7 else "") + resto[:2] + " " + resto[2:]
    if m_de and random.random() < .5:                        # "7 piezas de 37 por 34": la palabra "por" se escribe en vez de x (la etiqueta sigue siendo x)
        dibujo = dibujo.replace("x", "".join(random.choice("nos") for _ in range(3)))
    if m_de and random.random() < .4:                        # "... => no importa veta": nota escrita después de la medida (no va en la etiqueta)
        nota = " >" + " ".join("".join(random.choice("nodes") for _ in range(n)) for n in (2, random.randint(6, 8), random.randint(3, 5)))
        dibujo += nota
    W, H = 600, 100
    img = np.zeros((H, W), np.uint8)
    u = random.uniform(27, 42)          # tamaño de la letra (ancho de un dígito)
    grosor = random.randint(2, 6)
    inclina = random.uniform(-.15, .3)
    pend = random.uniform(-.05, .05)
    color = random.randint(150, 255)
    piezas, x = [], 0.0
    estilo = {}                          # la misma persona repite su forma de escribir
    punto_medio = random.random() < .2
    superindice = random.random() < .25  # algunos escriben el decimal pequeño y arriba (36.⁵)
    mnist = _digitos_mnist()
    hasy = _simbolos_hasy()
    usar_hasy = bool(hasy) and random.random() < .5          # x, -, > (y el punto a media altura) de personas reales
    escritores = _escritores_qmnist()
    usar_mnist = bool(mnist or escritores) and random.random() < .6   # renglones con dígitos manuscritos reales
    persona = random.choice(escritores) if escritores and random.random() < .75 else None   # toda la línea de una sola persona
    for c in dibujo:
        if c == "x" or (c.isdigit() and piezas and piezas[-1][0] == "x"):
            x += u * random.uniform(0, 1.8) if c == "x" else u * random.uniform(0, 1.4)
        forma = estilo.setdefault(c, random.choice(FORMAS[c]))
        w = u * ANCHOS.get(c, .85) * random.uniform(.85, 1.35)
        if c == " ":                                         # la cantidad escrita aparte, en el margen: hueco grande y variable
            w = u * random.uniform(.9, 4.5)
        dy = -u * .35 if c in ".," and random.random() < .7 else 0
        if c in ".," and punto_medio:                        # algunos escriben el punto decimal a media altura (66·6)
            dy = -u * random.uniform(.55, .95)
        vs = 1.0
        if c.isdigit() and piezas and piezas[-1][0] in ".,":
            dy = -u * random.uniform(0, .5)
            if superindice:
                vs, w, dy = .55, w * .6, -u * random.uniform(0, .1)
        if usar_mnist and c.isdigit() and ((persona and c in persona) or mnist):
            fuente = persona[c] if persona and c in persona else mnist[c]
            forma = random.choice(fuente)                  # un dígito real distinto en cada aparición (de la misma persona si hay)
            w = 1.6 * u * vs * (forma.shape[1] / forma.shape[0]) * random.uniform(.95, 1.2)
        if usar_hasy and c in _TAM_SIMBOLO and c in hasy and (c != "." or punto_medio):
            forma = random.choice(hasy[c])
            alto, _ = _TAM_SIMBOLO[c]
            if alto is None:                                   # el guion: ancho entre .6 y 1.0 u
                w = u * random.uniform(.6, 1.0)
            else:
                w = u * alto * (forma.shape[1] / forma.shape[0]) * random.uniform(.9, 1.15)
        piezas.append((c, forma, x, w, dy + random.uniform(-.07, .07) * u, vs))
        x += w + u * random.uniform(.05, .35) + (u * random.uniform(0, 1.4) if c in "=x)>-" else 0)
    escala = min(1.0, (W - 90) / max(x, 1))
    x0 = random.uniform(12, max(13, min(80, W - x * escala - 60)))
    y0 = H / 2 - u * .8 + random.uniform(-10, 10)
    for c, forma, px, w, dy, vs in piezas:
        if isinstance(forma, np.ndarray):                  # dígito MNIST: se pega como imagen
            Ht = max(8, int(1.6 * u * vs * random.uniform(.93, 1.07)))
            Wt = max(4, int(w * escala * random.uniform(.9, 1.0)))
            extra = 0.0
            if c in _TAM_SIMBOLO and not c.isdigit():           # símbolo HASY: otro tamaño y altura
                alto, desde = _TAM_SIMBOLO[c]
                Ht = max(3, int((alto * u if alto else Wt * forma.shape[0] / forma.shape[1]) * random.uniform(.93, 1.07)))
                extra = (desde - (0 if c != "." else 0.0)) * u - (Ht / 2 if c in "-." else 0)
            bmp = cv2.resize(forma, (Wt, Ht), interpolation=cv2.INTER_AREA)
            if grosor <= 3 and random.random() < .7:      # MNIST es grueso: afinar cuando el trazo debe ser fino
                bmp = cv2.erode(bmp, np.ones((2, 2), np.uint8))
            M2 = np.float32([[1, -inclina * .5, inclina * .5 * Ht * .5], [0, 1, 0]])
            bmp = cv2.warpAffine(bmp, M2, (Wt + 8, Ht))
            X0 = int(x0 + px * escala + random.gauss(0, u * .03))
            Y0 = int(y0 + dy + extra + pend * (X0 - W / 2) + random.gauss(0, u * .03))
            xa, ya = max(0, X0), max(0, Y0)
            xb, yb = min(W, X0 + bmp.shape[1]), min(H, Y0 + Ht)
            if xb > xa and yb > ya:
                trozo = (bmp[ya - Y0:yb - Y0, xa - X0:xb - X0].astype(np.float32) * (color / 255.0)).astype(np.uint8)
                img[ya:yb, xa:xb] = np.maximum(img[ya:yb, xa:xb], trozo)
            continue
        for trazo in forma:
            pts = []
            for a, b in trazo:
                X = x0 + (px + a * w + (1.6 - b) * u * inclina * .5) * escala
                Y = y0 + b * u * vs + dy + pend * (X - W / 2)
                pts.append((X + random.gauss(0, u * .03), Y + random.gauss(0, u * .03)))
            cv2.polylines(img, [np.int32(pts)], False, color, grosor, cv2.LINE_AA)

    # subrayados bajo grupos de números
    for _ in range(random.choice([0, 0, 1, 1, 2])):
        i = random.randrange(len(piezas))
        a = x0 + piezas[i][2] * escala
        b = a + u * random.uniform(1.5, 4) * escala
        y = y0 + u * random.uniform(1.75, 2.05) + pend * (a - W / 2)
        cv2.line(img, (int(a), int(y)), (int(b), int(y + pend * (b - a))), color, max(2, grosor - 1), cv2.LINE_AA)
    # cuadrícula, rayas sueltas, borde de la columna y restos del renglón vecino
    paso = random.randint(28, 50)
    tenue = random.randint(0, 100) if random.random() < .8 else random.randint(100, 170)
    for gx in range(random.randrange(paso), W, paso):
        cv2.line(img, (gx, 0), (gx + random.randint(-12, 12), H), tenue, 1)
    for gy in range(random.randrange(paso), H, paso):
        cv2.line(img, (0, gy), (W, gy + random.randint(-12, 12)), tenue, 1)
    if random.random() < .3:
        gx = random.randint(470, 590)
        cv2.line(img, (gx, 0), (gx - random.randint(0, 15), H), random.randint(90, 200), 2)
    if random.random() < .12:
        y = random.randint(20, 80)
        cv2.line(img, (0, y), (W, y + random.randint(-25, 25)), random.randint(100, 220), 2)
    if random.random() < .4:
        for _ in range(random.randint(1, 8)):
            px = random.randrange(W)
            py = random.choice([random.randint(-6, 6), random.randint(94, 106)])
            cv2.ellipse(img, (px, py), (random.randint(4, 16), random.randint(3, 14)),
                        random.randint(0, 180), 0, random.randint(120, 360), color, grosor)

    # deformación suave, desenfoque y ruido como los de una foto
    M = np.float32([[random.uniform(.94, 1.06), random.uniform(-.08, .08), random.uniform(-10, 10)],
                    [random.uniform(-.015, .015), random.uniform(.9, 1.12), random.uniform(-5, 5)]])
    img = cv2.warpAffine(img, M, (W, H))
    img = cv2.GaussianBlur(img, (0, 0), random.uniform(.4, 1.8))
    f = random.uniform(.35, 1.0)        # fotos pequeñas o comprimidas
    img = cv2.resize(cv2.resize(img, None, fx=f, fy=f, interpolation=cv2.INTER_AREA), (W, H),
                     interpolation=cv2.INTER_CUBIC)
    papel = random.randint(150, 225)
    foto = papel - img.astype(np.float32) * random.uniform(.35, .7)
    foto += np.random.normal(0, random.uniform(1, 7), foto.shape)
    return normalizar(np.clip(foto, 0, 255).astype(np.uint8)), texto
