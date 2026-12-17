"""Genera src/theme-light.css a partir de los CSS del proyecto: invierte la luminosidad de los colores fijos
(fondos oscuros -> claros, textos claros -> oscuros) y los limita a [data-theme="light"].
Uso:  python scripts/generar_tema_claro.py     (volver a correrlo si cambian los CSS)"""
import colorsys, re, sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
# catalogo-publico.css NO va: la tienda pública ya es clara por diseño y al invertirla quedaba texto oscuro sobre fondo oscuro
ARCHIVOS = ["index.css", "App.css", "catalogo-admin.css", "produccion-despieces.css",
            "ventas-operacion-v2.css", "styles/Clientes.css"]
PROPS = re.compile(r"^(background(-color|-image)?|color|border(-top|-right|-bottom|-left)?(-color)?|outline(-color)?|"
                   r"box-shadow|text-shadow|fill|stroke|caret-color|accent-color|--[\w-]*(bg|surface|border|text|color)[\w-]*)$")
COLOR = re.compile(r"#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\([^)]*\)|hsla?\([^)]*\)")


def parse(c):
    c = c.strip()
    if c.startswith("#"):
        h = c[1:]
        if len(h) in (3, 4):
            h = "".join(ch * 2 for ch in h)
        r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
        a = int(h[6:8], 16) / 255 if len(h) == 8 else 1.0
        return r, g, b, a
    nums = re.findall(r"[\d.]+%?", c)
    if c.startswith("rgb"):
        v = [float(n.rstrip("%")) * (2.55 if n.endswith("%") else 1) / 255 for n in nums[:3]]
        a = float(nums[3].rstrip("%")) / (100 if nums[3].endswith("%") else 1) if len(nums) > 3 else 1.0
        return v[0], v[1], v[2], a
    if c.startswith("hsl"):
        h, s, l = float(nums[0]) / 360, float(nums[1].rstrip("%")) / 100, float(nums[2].rstrip("%")) / 100
        r, g, b = colorsys.hls_to_rgb(h, l, s)
        a = float(nums[3]) if len(nums) > 3 else 1.0
        return r, g, b, a
    return None


def invertir(c):
    p = parse(c)
    if p is None:
        return c
    r, g, b, a = p
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if s > .55 and .3 < l < .72:                 # colores de acento (ámbar, azul, verde, rojo): se conservan
        return c
    l2 = 1 - l
    if l < .5:                                   # fondos/superficies oscuras -> claras con un tono ligeramente frío
        l2 = .97 - l * .25
        s *= .55
    else:                                        # textos y brillos claros -> oscuros
        l2 = max(.06, .98 - l * 1.0)
    r2, g2, b2 = colorsys.hls_to_rgb(h, min(1, l2), min(1, s))
    return f"rgba({round(r2*255)},{round(g2*255)},{round(b2*255)},{a:.3g})" if a < 1 else "#%02x%02x%02x" % (round(r2*255), round(g2*255), round(b2*255))


def bloques(texto, i=0):
    """Devuelve lista de (cabecera, cuerpo) del nivel actual, respetando llaves anidadas."""
    out, n = [], len(texto)
    while i < n:
        j = texto.find("{", i)
        if j < 0:
            break
        cab = texto[i:j].strip()
        d, k = 1, j + 1
        while k < n and d:
            d += (texto[k] == "{") - (texto[k] == "}")
            k += 1
        out.append((cab, texto[j + 1:k - 1]))
        i = k
    return out


# colores de "papel" (láminas, piezas, retales): ya son claros a propósito y no se invierten
PAPEL = re.compile(r"\.(cut-board(?!-shell)|cut-piece|piece-|tone-|mini-board|legend-canto|canto-)")


def regla(sel, cuerpo):
    if PAPEL.search(sel):
        return ""
    decls = [d.strip() for d in re.split(r";(?![^(]*\))", cuerpo) if d.strip()]
    fondo_acento = False
    for d in decls:
        if d.lower().startswith("background") and ":" in d:
            for c in COLOR.findall(d):
                p = parse(c)
                if p:
                    h, l, s = colorsys.rgb_to_hls(*p[:3])
                    if s > .55 and .3 < l < .72 and p[3] > .5:
                        fondo_acento = True
    nuevas = []
    for d in decls:
        if ":" not in d:
            continue
        prop, val = d.split(":", 1)
        prop = prop.strip()
        if not PROPS.match(prop) or not COLOR.search(val):
            continue
        if fondo_acento and prop.lower() in ("color", "background", "background-color", "background-image"):
            continue
        imp = " !important" if "!important" in val else ""
        if "shadow" in prop.lower():                # las sombras siguen siendo oscuras, pero más suaves
            def sombra(m):
                p = parse(m.group(0))
                if p and colorsys.rgb_to_hls(*p[:3])[1] < .25:
                    return f"rgba(30,41,59,{min(.22, p[3] * .45):.2f})"
                return m.group(0)
            v2 = COLOR.sub(sombra, val.replace("!important", "").strip())
        else:
            v2 = COLOR.sub(lambda m: invertir(m.group(0)), val.replace("!important", "").strip())
        if v2 != val.replace("!important", "").strip():
            nuevas.append(f"  {prop}: {v2}{imp};")
    if not nuevas:
        return ""
    sels = []
    for s in sel.split(","):
        s = s.strip()
        if not s or s.startswith("@") or "keyframes" in s:
            continue
        if s in (":root", "html"):
            continue                                 # las variables del tema claro se definen a mano en src/theme.css
        elif s.startswith(("html ", "body", ":root ")):
            sels.append('[data-theme="light"] ' + re.sub(r"^(html|:root)\s+", "", s))
        elif s in ("*",):
            continue
        else:
            sels.append('[data-theme="light"] ' + s)
    return ",\n".join(sels) + " {\n" + "\n".join(nuevas) + "\n}\n" if sels else ""


def procesar(texto):
    salida = []
    for cab, cuerpo in bloques(texto):
        if cab.startswith("@media") or cab.startswith("@supports"):
            interior = procesar(cuerpo)
            if interior.strip():
                salida.append(f"{cab} {{\n{interior}}}\n")
        elif cab.startswith("@"):
            continue
        else:
            salida.append(regla(cab, cuerpo))
    return "".join(salida)


total = ["/* GENERADO por scripts/generar_tema_claro.py. No editar a mano. Tema claro = inversión de luminosidad de los colores fijos. */\n"]
for nombre in ARCHIVOS:
    ruta = SRC / nombre
    if ruta.exists():
        t = re.sub(r"/\*.*?\*/", "", ruta.read_text(encoding="utf-8"), flags=re.S)
        t = chr(10).join(x for x in t.split(chr(10)) if not x.lstrip().startswith(("@import", "@tailwind")))
        total.append(f"\n/* {nombre} */\n" + procesar(t))
(SRC / "theme-light.css").write_text("".join(total), encoding="utf-8")
print("theme-light.css:", len("".join(total)) // 1024, "KB")
