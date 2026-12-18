"""¿Este renglón es una medida (cantidad / largo x ancho) o es texto (título, subtítulo, anotación)?

Un clasificador pequeño (sklearn) mira lo que el modelo de lectura ve en el recorte: si lo leído es válido, qué tan seguro,
cuánto se parece a dígitos y 'x', cuánta tinta hay. Se entrena con herramientas/entrenar_filtro.py con los renglones que alguien
corrigió (medidas) y los que se descartaron (texto). Si no hay modelo guardado, todo se considera medida (comportamiento anterior).
"""
from pathlib import Path

import numpy as np

from lector.modelo import ALFABETO

RUTA = Path(__file__).resolve().parent.parent / "filtro_texto.joblib"
UMBRAL = 0.35          # probabilidad mínima de ser medida; por debajo se trata como texto
_cache = {}


def _libre(logp):
    idx = np.asarray(logp).argmax(1)
    out, prev = [], 0
    for i in idx:
        if i != prev and i != 0:
            out.append(ALFABETO[i - 1])
        prev = i
    return "".join(out)


def caracteristicas(rec, logp, res):
    """rec: recorte 64x512 (uint8); logp: log-probs (T,C); res: resultado de leer_renglon."""
    lib = _libre(logp)
    return [float(res["valido"]), res["conf"], res["gap"], len(res["texto"]),
            sum(c.isdigit() for c in lib) / max(1, len(lib)), float("x" in lib), len(lib), float((np.asarray(rec) > 128).mean())]


def _modelo():
    if "m" not in _cache:
        try:
            import joblib
            _cache["m"] = joblib.load(RUTA) if RUTA.exists() else None
        except Exception:
            _cache["m"] = None
    return _cache["m"]


def prob_medida(rec, logp, res):
    m = _modelo()
    if m is None:
        return 1.0
    return float(m.predict_proba([caracteristicas(rec, logp, res)])[0, 1])


def es_medida(rec, logp, res):
    return prob_medida(rec, logp, res) >= UMBRAL
