import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import "./visor3d.css";

/*
  Visor 3D de un mueble del catálogo. Recibe el modelo guardado en catalogo_productos.modelo_3d:
    { unidades: "cm", colgado?: bool, piezas: [ {t:"caja", p:[x,y,z], s:[w,h,d], m}, {t:"cajon", p, s, fondo, m} ] }
  x = frente, y = alto, z = fondo (0 = atrás). Si no hay modelo, arma una caja con las medidas generales.
  Arrastrar: girar · rueda / pellizco: acercar · clic derecho o dos dedos: desplazar.
*/

const CM = 0.01; // la escena trabaja en metros

const COLORES = {
  blanco: { color: "#f1eee8", rugosidad: 0.55 },
  grafito: { color: "#3d4146", rugosidad: 0.62 },
  negro: { color: "#1c1c1e", rugosidad: 0.5 },
};

function texturaMadera() {
  // veta procedimental (sin archivos externos): fondo cálido + vetas suaves con variaciones
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#b8895c";
  g.fillRect(0, 0, 512, 512);
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 140; i += 1) {
    const y = azar() * 512;
    const amp = 2 + azar() * 7;
    const fase = azar() * Math.PI * 2;
    const tono = 95 + Math.floor(azar() * 45);
    g.strokeStyle = `rgba(${tono}, ${Math.floor(tono * 0.72)}, ${Math.floor(tono * 0.46)}, ${0.1 + azar() * 0.2})`;
    g.lineWidth = 0.6 + azar() * 2.2;
    g.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const yy = y + Math.sin(x / (40 + amp * 6) + fase) * amp + Math.sin(x / 9 + fase) * 0.6;
      if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// UV escaladas al tamaño real de cada cara: la veta no se estira en tableros largos
function cajaConVeta(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const caras = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x, -x, +y, -y, +z, -z
  for (let cara = 0; cara < 6; cara += 1) {
    const [a, b] = caras[cara];
    for (let k = 0; k < 4; k += 1) {
      const i = cara * 4 + k;
      uv.setXY(i, uv.getX(i) * (a / 0.6), uv.getY(i) * (b / 0.6));
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function modeloPorDefecto(producto) {
  const w = Number(producto?.ancho_cm) || 60;
  const h = Number(producto?.alto_cm) || 60;
  const d = Number(producto?.profundidad_cm) || 40;
  return { aproximado: true, piezas: [{ t: "caja", p: [0, 0, 0], s: [w, h, d], m: "roble" }] };
}

function formatoCm(v) {
  return `${Number(v.toFixed(1)).toLocaleString("es-CO")} cm`;
}

export default function Visor3D({ modelo, producto, alto = 520 }) {
  const contenedor = useRef(null);
  const api = useRef({});
  const [cajonesAbiertos, setCajonesAbiertos] = useState(false);
  const [cotas, setCotas] = useState(true);
  const [interactuo, setInteractuo] = useState(false);
  // se comprueba una vez si el navegador tiene WebGL (sin él no hay vista 3D)
  const [error] = useState(() => {
    try {
      const c = document.createElement("canvas");
      return c.getContext("webgl2") || c.getContext("webgl") ? "" : "Este navegador no puede mostrar la vista 3D. Prueba con Chrome, Edge o Firefox actualizados.";
    } catch {
      return "Este navegador no puede mostrar la vista 3D.";
    }
  });

  const datos = modelo?.piezas?.length ? modelo : modeloPorDefecto(producto);
  const hayCajones = datos.piezas.some((p) => p.t === "cajon");

  useEffect(() => {
    const host = contenedor.current;
    if (!host || error) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: false });
    } catch {
      return undefined;
    }

    const ancho = () => host.clientWidth || 600;
    const altoPx = () => host.clientHeight || alto;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(ancho(), altoPx());
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute("aria-label", `Modelo 3D de ${producto?.nombre || "el mueble"}. Arrastra para girar.`);
    renderer.domElement.setAttribute("role", "img");
    host.appendChild(renderer.domElement);

    const etiquetas = new CSS2DRenderer();
    etiquetas.setSize(ancho(), altoPx());
    etiquetas.domElement.className = "visor3d-etiquetas";
    host.appendChild(etiquetas.domElement);

    const escena = new THREE.Scene();
    escena.background = new THREE.Color("#f4efe8");
    const pmrem = new THREE.PMREMGenerator(renderer);
    const entorno = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    escena.environment = entorno;

    // ---------- materiales ----------
    const veta = texturaMadera();
    const materiales = {
      roble: new THREE.MeshStandardMaterial({ map: veta, roughness: 0.6, metalness: 0 }),
    };
    for (const [nombre, c] of Object.entries(COLORES)) {
      materiales[nombre] = new THREE.MeshStandardMaterial({ color: c.color, roughness: c.rugosidad, metalness: 0 });
    }
    const material = (m) => materiales[m] || materiales.roble;
    const bordes = new THREE.LineBasicMaterial({ color: "#3a2f25", transparent: true, opacity: 0.22 });

    // ---------- mueble ----------
    const mueble = new THREE.Group();
    const cajones = [];
    const agregarCaja = (padre, x, y, z, w, h, d, m) => {
      const geo = cajaConVeta(w * CM, h * CM, d * CM);
      const malla = new THREE.Mesh(geo, material(m));
      malla.position.set((x + w / 2) * CM, (y + h / 2) * CM, (z + d / 2) * CM);
      malla.castShadow = true;
      malla.receiveShadow = true;
      malla.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), bordes));
      padre.add(malla);
      return malla;
    };

    for (const pieza of datos.piezas) {
      const [x, y, z] = pieza.p;
      const [w, h, d] = pieza.s;
      if (pieza.t === "cajon") {
        const grupo = new THREE.Group();
        agregarCaja(grupo, x, y, z, w, h, d, pieza.m);                          // frente
        const prof = Math.max(6, Number(pieza.fondo) || 30);
        const e = 1.2, hi = Math.max(4, h - 3.5), xi = x + 1.5, wi = Math.max(4, w - 3);
        const zi = z - prof;
        const interior = pieza.m === "negro" || pieza.m === "grafito" ? pieza.m : "blanco";
        agregarCaja(grupo, xi, y + 1.5, zi, e, hi, prof, interior);              // costados del cajón
        agregarCaja(grupo, xi + wi - e, y + 1.5, zi, e, hi, prof, interior);
        agregarCaja(grupo, xi, y + 1.5, zi, wi, e, prof, interior);              // fondo
        agregarCaja(grupo, xi, y + 1.5, zi, wi, hi, e, interior);                // trasera
        mueble.add(grupo);
        cajones.push({ grupo, recorrido: prof * 0.72 * CM });
      } else {
        agregarCaja(mueble, x, y, z, w, h, d, pieza.m);
      }
    }

    // medidas del conjunto y centrado en el origen
    const caja3 = new THREE.Box3().setFromObject(mueble);
    const tam = caja3.getSize(new THREE.Vector3());
    const elevacion = datos.colgado ? 0.45 : 0;
    mueble.position.set(-caja3.min.x - tam.x / 2, -caja3.min.y + elevacion, -caja3.min.z - tam.z / 2);
    escena.add(mueble);

    // ---------- piso, pared (flotantes) y luces ----------
    const radio = Math.max(tam.x, tam.y + elevacion, tam.z);
    const piso = new THREE.Mesh(
      new THREE.CircleGeometry(Math.max(2.5, radio * 3), 64),
      new THREE.MeshStandardMaterial({ color: "#e9e0d4", roughness: 0.95 })
    );
    piso.rotation.x = -Math.PI / 2;
    piso.receiveShadow = true;
    escena.add(piso);

    if (datos.colgado) {
      const pared = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.max(2.4, tam.x * 4), 2.2),
        new THREE.MeshStandardMaterial({ color: "#ece6dd", roughness: 1 })
      );
      pared.position.set(0, 1.1, -tam.z / 2 - 0.001);
      pared.receiveShadow = true;
      escena.add(pared);
    }

    escena.add(new THREE.HemisphereLight("#fffaf2", "#b8a58c", 0.55));
    const sol = new THREE.DirectionalLight("#fff6e8", 2.1);
    sol.position.set(radio * 1.6 + 0.8, radio * 2.4 + 1.6, radio * 1.9 + 1.2);
    sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048);
    const s = Math.max(1, radio * 1.6);
    Object.assign(sol.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.1, far: 20 });
    sol.shadow.bias = -0.0004;
    sol.shadow.radius = 4;
    escena.add(sol);

    // ---------- cotas ----------
    const grupoCotas = new THREE.Group();
    const lineaCota = new THREE.LineBasicMaterial({ color: "#7a4e1d" });
    const sep = Math.max(0.05, radio * 0.08);
    const x0 = -tam.x / 2, x1 = tam.x / 2, y0 = elevacion, y1 = elevacion + tam.y, z0 = -tam.z / 2, z1 = tam.z / 2;
    const cota = (a, b, texto, desplazTick) => {
      const pts = [a, b];
      const tick = desplazTick.clone().multiplyScalar(0.35);
      pts.push(a.clone().add(tick), a.clone().sub(tick), b.clone().add(tick), b.clone().sub(tick));
      const geo = new THREE.BufferGeometry().setFromPoints([pts[0], pts[1], pts[2], pts[3], pts[4], pts[5]]);
      geo.setIndex([0, 1, 2, 3, 4, 5]);
      grupoCotas.add(new THREE.LineSegments(geo, lineaCota));
      const div = document.createElement("div");
      div.className = "visor3d-cota";
      div.textContent = texto;
      const etiqueta = new CSS2DObject(div);
      etiqueta.position.copy(a.clone().add(b).multiplyScalar(0.5));
      grupoCotas.add(etiqueta);
    };
    cota(new THREE.Vector3(x0, y0 + 0.002, z1 + sep), new THREE.Vector3(x1, y0 + 0.002, z1 + sep), `Frente ${formatoCm(tam.x / CM)}`, new THREE.Vector3(0, 0, sep));
    cota(new THREE.Vector3(x1 + sep, y0, z1), new THREE.Vector3(x1 + sep, y1, z1), `Alto ${formatoCm(tam.y / CM)}`, new THREE.Vector3(sep, 0, 0));
    cota(new THREE.Vector3(x1 + sep, y0 + 0.002, z0), new THREE.Vector3(x1 + sep, y0 + 0.002, z1), `Fondo ${formatoCm(tam.z / CM)}`, new THREE.Vector3(sep, 0, 0));
    escena.add(grupoCotas);

    // ---------- cámara y controles ----------
    const camara = new THREE.PerspectiveCamera(35, ancho() / altoPx(), 0.01, 100);
    const objetivo = new THREE.Vector3(0, elevacion + tam.y * 0.45, 0);
    const distancia = Math.max(0.9, radio * 2.6);
    const vistas = {
      tresCuartos: new THREE.Vector3(distancia * 0.62, objetivo.y + distancia * 0.38, distancia * 0.78),
      frente: new THREE.Vector3(0, objetivo.y + distancia * 0.08, distancia),
      lado: new THREE.Vector3(distancia, objetivo.y + distancia * 0.08, 0.0001),
      arriba: new THREE.Vector3(0.0001, objetivo.y + distancia * 1.05, 0.05),
    };
    camara.position.copy(vistas.tresCuartos);

    const controles = new OrbitControls(camara, renderer.domElement);
    controles.target.copy(objetivo);
    controles.enableDamping = true;
    controles.dampingFactor = 0.08;
    controles.minDistance = radio * 0.9;
    controles.maxDistance = distancia * 2.6;
    controles.maxPolarAngle = Math.PI * 0.495;
    controles.autoRotate = true;
    controles.autoRotateSpeed = 0.9;
    controles.update();

    let destinoCamara = null;
    const alInteractuar = () => {
      controles.autoRotate = false;
      destinoCamara = null;
      setInteractuo(true);
    };
    controles.addEventListener("start", alInteractuar);

    // ---------- animación ----------
    let abrir = false;
    let reloj = performance.now();
    let cuadro = 0;
    const animar = (ahora) => {
      const dt = Math.min(0.05, (ahora - reloj) / 1000);
      reloj = ahora;
      for (const c of cajones) {
        const meta = abrir ? c.recorrido : 0;
        c.grupo.position.z += (meta - c.grupo.position.z) * Math.min(1, dt * 7);
      }
      if (destinoCamara) {
        camara.position.lerp(destinoCamara, Math.min(1, dt * 5));
        if (camara.position.distanceTo(destinoCamara) < 0.002) destinoCamara = null;
      }
      controles.update();
      renderer.render(escena, camara);
      etiquetas.render(escena, camara);
      cuadro = requestAnimationFrame(animar);
    };
    cuadro = requestAnimationFrame(animar);

    const alRedimensionar = () => {
      camara.aspect = ancho() / altoPx();
      camara.updateProjectionMatrix();
      renderer.setSize(ancho(), altoPx());
      etiquetas.setSize(ancho(), altoPx());
    };
    const observador = new ResizeObserver(alRedimensionar);
    observador.observe(host);

    api.current = {
      vista: (nombre) => {
        controles.autoRotate = false;
        setInteractuo(true);
        destinoCamara = vistas[nombre].clone();
        controles.target.copy(objetivo);
      },
      cajones: (v) => { abrir = v; },
      cotas: (v) => { grupoCotas.visible = v; etiquetas.domElement.style.display = v ? "" : "none"; },
    };

    return () => {
      cancelAnimationFrame(cuadro);
      observador.disconnect();
      controles.dispose();
      escena.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      Object.values(materiales).forEach((m) => m.dispose());
      veta.dispose();
      entorno.dispose();
      pmrem.dispose();
      renderer.dispose();
      host.innerHTML = "";
      api.current = {};
    };
    // el modelo cambia solo al cambiar de producto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelo, producto?.slug]);

  useEffect(() => { api.current.cajones?.(cajonesAbiertos); }, [cajonesAbiertos]);
  useEffect(() => { api.current.cotas?.(cotas); }, [cotas]);

  const pantallaCompleta = () => {
    const el = contenedor.current?.parentElement;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.();
  };

  if (error) return <div className="visor3d-error" style={{ minHeight: alto }}>{error}</div>;

  return (
    <div className="visor3d">
      <div className="visor3d-lienzo" ref={contenedor} style={{ height: alto }} />

      <div className="visor3d-vistas" role="group" aria-label="Vistas">
        <button type="button" onClick={() => api.current.vista?.("tresCuartos")}>3/4</button>
        <button type="button" onClick={() => api.current.vista?.("frente")}>Frente</button>
        <button type="button" onClick={() => api.current.vista?.("lado")}>Lado</button>
        <button type="button" onClick={() => api.current.vista?.("arriba")}>Arriba</button>
      </div>

      <div className="visor3d-acciones">
        {hayCajones && (
          <button type="button" className={cajonesAbiertos ? "is-on" : ""} aria-pressed={cajonesAbiertos}
                  onClick={() => setCajonesAbiertos((v) => !v)}>
            {cajonesAbiertos ? "Cerrar cajones" : "Abrir cajones"}
          </button>
        )}
        <button type="button" className={cotas ? "is-on" : ""} aria-pressed={cotas} onClick={() => setCotas((v) => !v)}>
          Medidas
        </button>
        <button type="button" onClick={pantallaCompleta} aria-label="Pantalla completa">⤢</button>
      </div>

      {!interactuo && <div className="visor3d-ayuda">Arrastra para girar · rueda o pellizco para acercar</div>}
      {datos.aproximado && <div className="visor3d-nota">Vista aproximada con las medidas generales</div>}
    </div>
  );
}
