"""Reglas de qué es un renglón válido. Un solo lugar para todo el proyecto.

Estilos (la flecha se guarda como '>'):
    2=201.5x14   2)201.5x14   2-201.5x14     cantidad, separador, largo x ancho
    2de72x32                                  "2 de 72 x 32" / "2 Tablas de 72 x 32" (las palabras antes de 'de' no se escriben)
    130x57=1     130x57>1                     largo x ancho, cantidad
    75x45                                     sin cantidad (se marca para revisar)
Medidas entre MEDIDA_MIN y MEDIDA_MAX (cm); cantidad entre 1 y 99. Acepta coma decimal (36,8).
Los medios (1/2) se anotan como .5.
"""
import re

import json
from pathlib import Path

try:                                   # reglas editables en parametros.json (si falta o está mal, se usan estas)
    _P = json.loads((Path(__file__).resolve().parent.parent / "parametros.json").read_text(encoding="utf-8"))
except Exception:
    _P = {}
MEDIDA_MIN, MEDIDA_MAX = float(_P.get("medida_min", 1)), float(_P.get("medida_max", 250))
CANTIDAD_MAX = int(_P.get("cantidad_max", 99))
ACEPTAR_INCOMPLETAS = bool(_P.get("aceptar_medidas_incompletas", True))
_SEP1 = re.escape(_P.get("separadores_cantidad_primero", "=)- "))
_SEP2 = re.escape(_P.get("separadores_cantidad_final", "=>- "))
M_ = r"(\d+(?:[.,]\d+)?)"
CANT_PRIMERO = re.compile(rf"^(\d{{1,2}})[{_SEP1}]{M_}x{M_}$")    # 2=201.5x14   2)201.5x14   2-201.5x14   2 201.5x14
CANT_DE = re.compile(rf"^(\d{{1,2}})de{M_}x{M_}$")               # 2 de 72 x 32   /   7 piezas de 37 por 34  ("por" = x)
CANT_AL_FINAL = re.compile(rf"^{M_}x{M_}[{_SEP2}](\d{{1,2}})$")   # 130x57=1   130x57>1
SIN_CANTIDAD = re.compile(rf"^{M_}x{M_}$")                        # 75x45
SOLO_ANCHO = re.compile(rf"^x{M_}$")                              # x37   (el renglón trae solo una medida: falta el largo)
SOLO_LARGO = re.compile(rf"^{M_}x$")                              # 37x   (falta el ancho)


def a_numero(v):
    return float(v.replace(",", "."))


def partes(texto):
    """(cantidad, largo, ancho) como texto ('' si no trae cantidad), o None si no tiene forma de renglón."""
    for er in (CANT_PRIMERO, CANT_DE):
        m = er.match(texto)
        if m:
            return m.group(1), m.group(2), m.group(3)
    m = CANT_AL_FINAL.match(texto)
    if m:
        return m.group(3), m.group(1), m.group(2)
    m = SIN_CANTIDAD.match(texto)
    if m:
        return "", m.group(1), m.group(2)
    if ACEPTAR_INCOMPLETAS:
        m = SOLO_ANCHO.match(texto)
        if m:
            return "", "", m.group(1)
        m = SOLO_LARGO.match(texto)
        if m:
            return "", m.group(1), ""
    return None


def incompleta(texto):
    """¿Es un renglón con una sola medida (x37 / 37x)?"""
    p = partes(texto)
    return bool(p) and (p[1] == "" or p[2] == "")


def valido(texto):
    """¿Es 'fondos' o un renglón con medidas y cantidad razonables?"""
    if texto == "fondos":
        return True
    p = partes(texto)
    if not p:
        return False
    cant, largo, ancho = p
    return (cant == "" or 1 <= int(cant) <= CANTIDAD_MAX) and all(v == "" or MEDIDA_MIN <= a_numero(v) <= MEDIDA_MAX for v in (largo, ancho))
