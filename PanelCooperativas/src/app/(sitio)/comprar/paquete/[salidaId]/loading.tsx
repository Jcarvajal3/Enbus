import s from "@/components/pasajero/compra-boleto/compra.module.css";

/** Esqueleto mientras se leen la sesión, la salida del paquete y los métodos de pago. */
export default function CargandoCompraPaquete() {
  return (
    <div className={`s-marco ${s.pagina}`}>
      <div role="status" aria-live="polite" className={s.contenido}>
        <span className="sr-only">Preparando tu reserva…</span>
        <div className={`${s.esqueleto} ${s.esqueletoTitulo}`} aria-hidden />
        <div className={`${s.esqueleto} ${s.esqueletoResumen}`} aria-hidden />
        <div className={`${s.esqueleto} ${s.esqueletoMapa}`} aria-hidden />
      </div>
    </div>
  );
}
