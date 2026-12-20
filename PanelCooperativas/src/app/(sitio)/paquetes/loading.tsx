import s from "@/components/pasajero/paquetes/paquetes-sitio.module.css";

/** Esqueleto mientras carga el catálogo público de paquetes. */
export default function CargandoPaquetes() {
  return (
    <>
      <section className={s.banda} aria-hidden>
        <div className={`s-marco ${s.bandaInterior}`}>
          <div className={`${s.skelBloque} ${s.skelTitulo}`} />
          <div className={`${s.skelBloque} ${s.skelBajada}`} />
        </div>
      </section>
      <div className={`s-marco ${s.cuerpo}`} role="status" aria-live="polite">
        <span className="sr-only">Cargando paquetes turísticos…</span>
        <div className={`${s.skelBloque} ${s.skelFiltros}`} aria-hidden />
        <div className={s.grid} aria-hidden>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={`${s.skelBloque} ${s.skelCard}`} />
          ))}
        </div>
      </div>
    </>
  );
}
