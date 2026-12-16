export default function Logo({ compacto = false, subtitulo = "Del cuaderno al corte" }) {
  return (
    <span className="trazo-logo">
      <img src="/trazo-logo.svg" alt="Trazo" />
      {!compacto && (
        <span>
          <strong>TRAZO</strong>
          {subtitulo ? <small>{subtitulo}</small> : null}
        </span>
      )}
    </span>
  );
}
