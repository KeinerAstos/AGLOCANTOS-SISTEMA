"""Lee un renglón a partir de lo que devuelve la red, obligando a que el resultado sea un renglón válido.

La red da, para cada pedacito de la imagen, una probabilidad por cada letra. Aquí se buscan las mejores
combinaciones (búsqueda en haz) y se escoge la mejor que cumpla el formato (formato.valido). Si ninguna lo
cumple se devuelve la mejor sin restricción, marcada como no válida: suele ser una nota y no una medida.
"""
import math

import numpy as np

from lector.formato import valido
from lector.modelo import ALFABETO, ANCHO

NEG = -1e30


def _lse(a, b):
    if a < b:
        a, b = b, a
    return a if b <= NEG else a + math.log1p(math.exp(b - a))


def haz(logp, k=40, poda=-9.0):
    """Mejores k hipótesis [(log_prob, (índices...))] por búsqueda en haz de CTC."""
    T, C = logp.shape
    filas = logp.tolist()
    beams = {(): (0.0, NEG)}
    for t in range(T):
        lp = filas[t]
        cand = [c for c in range(1, C) if lp[c] > poda]
        nuevo = {}
        for pref, (pb, pnb) in beams.items():
            ptot = _lse(pb, pnb)
            e = nuevo.setdefault(pref, [NEG, NEG])
            e[0] = _lse(e[0], ptot + lp[0])
            for c in cand:
                n2 = pref + (c,)
                if pref and pref[-1] == c:
                    e[1] = _lse(e[1], pnb + lp[c])                 # misma letra seguida: sigue siendo una
                    e2 = nuevo.setdefault(n2, [NEG, NEG])
                    e2[1] = _lse(e2[1], pb + lp[c])                # letra repetida solo si hubo un hueco
                else:
                    e2 = nuevo.setdefault(n2, [NEG, NEG])
                    e2[1] = _lse(e2[1], ptot + lp[c])
        beams = dict(sorted(nuevo.items(), key=lambda kv: -_lse(*kv[1]))[:k])
    return sorted(((_lse(*v), key) for key, v in beams.items()), reverse=True)


def alinear(logp, idx):
    """Alineación forzada: para cada letra de idx, los pasos de tiempo (ini, fin) que ocupa."""
    T, L = len(logp), len(idx)
    if L == 0 or T < L:
        return []
    S = 2 * L + 1
    ext = [0] * S
    ext[1::2] = idx
    lp = np.asarray(logp)[:, ext]                                  # (T, S): log-prob de cada estado en cada instante
    dp = np.full((T, S), NEG)
    atras = np.zeros((T, S), np.int8)
    dp[0, 0] = lp[0, 0]
    dp[0, 1] = lp[0, 1]
    salto = np.array([s >= 2 and ext[s] != 0 and ext[s] != ext[s - 2] for s in range(S)])
    for t in range(1, T):
        prev = dp[t - 1]
        a0 = prev
        a1 = np.concatenate([[NEG], prev[:-1]])
        a2 = np.where(salto, np.concatenate([[NEG, NEG], prev[:-2]]), NEG)
        pila = np.stack([a0, a1, a2])
        atras[t] = pila.argmax(0)
        dp[t] = pila.max(0) + lp[t]
    s = S - 1 if dp[T - 1, S - 1] >= dp[T - 1, S - 2] else S - 2
    camino = [0] * T
    for t in range(T - 1, -1, -1):
        camino[t] = s
        s -= atras[t, s]
    tramos = {}
    for t, s in enumerate(camino):
        if s % 2 == 1:
            a, b = tramos.get(s // 2, (t, t))
            tramos[s // 2] = (a, t)
    return [tramos[j] for j in range(L) if j in tramos]


def leer_renglon(logp, k=40):
    """logp: (T, C) log-probabilidades de un renglón.
    Devuelve dict: texto, valido, conf (prob. de la letra más dudosa), probs (por letra), tramos (por letra),
    gap (cuánto peor es la mejor válida frente a la mejor libre, en log-prob)."""
    logp = np.asarray(logp, np.float64)
    hip = haz(logp, k)
    libre = hip[0]
    elegida = None
    for score, idx in hip:
        texto = "".join(ALFABETO[i - 1] for i in idx)
        if valido(texto):
            elegida = (score, idx)
            break
    es_valido = elegida is not None
    score, idx = elegida or libre
    texto = "".join(ALFABETO[i - 1] for i in idx)
    tramos = alinear(logp, list(idx))
    probs = [float(np.exp(max(logp[t, idx[j]] for t in range(a, b + 1)))) for j, (a, b) in enumerate(tramos)] if len(tramos) == len(idx) else []
    return dict(texto=texto, valido=es_valido, conf=min(probs) if probs else 0.0, probs=probs, tramos=tramos,
                gap=float(libre[0] - score), T=len(logp))


def fin_en_pixeles(res, ancho=ANCHO, margen=10):
    """Posición x (en la imagen normalizada) donde termina la última letra leída."""
    if not res["tramos"]:
        return 0
    return min(ancho, int((res["tramos"][-1][1] + 1) * ancho / res["T"]) + margen)
