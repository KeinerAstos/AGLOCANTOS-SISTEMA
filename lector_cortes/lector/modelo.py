"""Red pequeña (CNN + GRU + CTC) que lee un renglón completo."""
import torch
from torch import nn

ALTO, ANCHO = 64, 512                       # tamaño de entrada de cada renglón
# ">" es la flecha; "-" y " " (espacio) pueden separar la cantidad; d,e para "de"; f,o,n,d,s para "fondos"
# el índice 0 queda para el "blanco" de CTC
ALFABETO = "0123456789.,x=)>-fondes "
# alfabetos de modelos guardados antes (clave: número de salidas): permiten abrirlos aunque el alfabeto haya crecido
ALFABETOS_VIEJOS = {22: "0123456789.,x=)>fonds", 24: "0123456789.,x=)>-fondes"}


def cargar_pesos(red, ruta):
    """Carga un modelo guardado; si se entrenó con un alfabeto más corto, copia lo aprendido y deja las letras nuevas en blanco."""
    viejo = torch.load(ruta, weights_only=True, map_location="cpu")   # abre también modelos guardados en GPU
    n_viejo = viejo["salida.weight"].shape[0]
    if n_viejo == len(ALFABETO) + 1:
        red.load_state_dict(viejo)
        return ""
    nuevo = red.state_dict()
    for k, v in viejo.items():
        if k in nuevo and nuevo[k].shape == v.shape:
            nuevo[k] = v
    w, b = viejo["salida.weight"], viejo["salida.bias"]
    nuevo["salida.weight"][0], nuevo["salida.bias"][0] = w[0], b[0]
    for i, c in enumerate(ALFABETOS_VIEJOS[n_viejo]):
        if c in ALFABETO:
            j = ALFABETO.index(c)
            nuevo["salida.weight"][j + 1], nuevo["salida.bias"][j + 1] = w[i + 1], b[i + 1]
    red.load_state_dict(nuevo)
    return "".join(c for c in ALFABETO if c not in ALFABETOS_VIEJOS[n_viejo])


class Lector(nn.Module):
    def __init__(self):
        super().__init__()

        def bloque(e, s, pool):
            return [nn.Conv2d(e, s, 3, padding=1, bias=False), nn.BatchNorm2d(s),
                    nn.ReLU(inplace=True), nn.MaxPool2d(pool)]

        # red ligera: la 1ª capa baja la resolución a la mitad con paso 2 (entrena más rápido con la entrada grande)
        self.cnn = nn.Sequential(
            nn.Conv2d(1, 10, 5, stride=2, padding=2, bias=False), nn.BatchNorm2d(10), nn.ReLU(inplace=True),
            *bloque(10, 20, 2), *bloque(20, 32, 2), *bloque(32, 56, (2, 1)))
        self.rnn = nn.GRU(56 * (ALTO // 16), 96, num_layers=1, bidirectional=True, batch_first=True)
        self.salida = nn.Linear(192, len(ALFABETO) + 1)

    def forward(self, x):                      # x: (N, 1, ALTO, ANCHO) -> ANCHO/8 pasos de tiempo
        f = self.cnn(x).flatten(1, 2).transpose(1, 2)     # (N, ANCHO/8, 64*ALTO/16)
        return self.salida(self.rnn(f)[0])


def decodificar_detalle(logits):
    """Por renglón: lista de (letra, probabilidad, columna_de_salida) de cada letra leída."""
    prob, idx = logits.softmax(2).max(2)
    res = []
    for p, fila in zip(prob, idx):
        letras, ant = [], 0
        for t, (pi, i) in enumerate(zip(p.tolist(), fila.tolist())):
            if i and i != ant:
                letras.append((ALFABETO[i - 1], pi, t))
            ant = i
        res.append(letras)
    return res


def decodificar(logits):
    """Devuelve (texto, confianza) de cada renglón."""
    prob, idx = logits.softmax(2).max(2)
    res = []
    for p, fila in zip(prob, idx):
        texto, conf, ant = "", 1.0, 0
        for pi, i in zip(p.tolist(), fila.tolist()):
            if i and i != ant:
                texto += ALFABETO[i - 1]
                conf = min(conf, pi)
            ant = i
        res.append((texto, conf))
    return res
