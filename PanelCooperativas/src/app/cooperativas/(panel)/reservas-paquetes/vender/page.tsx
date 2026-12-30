import { Suspense } from "react";
import { redirect } from "next/navigation";
import { MigaObjeto } from "@/components/miga-objeto";
import { VentaPaquetePagina } from "@/components/paquetes/venta/venta-paquete-pagina";
import type {
  PaqueteParaVenta,
  SalidaVentaPaquete,
} from "@/components/paquetes/venta/tipos";
import { Skeleton } from "@/components/ui/skeleton";
import { hoyVE } from "@/lib/fechas";
import { INICIO } from "@/lib/navigation";
import { exigirModuloPanel } from "@/lib/supabase/auth-guards";
import { createClient } from "@/lib/supabase/server";
import {
  normalizarPaquete,
  normalizarSalidaPaquete,
} from "@/lib/types/paquetes";

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function primerParam(valor: string | string[] | undefined): string | null {
  if (typeof valor === "string") {
    const limpio = valor.trim();
    return limpio.length > 0 ? limpio : null;
  }
  if (Array.isArray(valor) && typeof valor[0] === "string") {
    const limpio = valor[0].trim();
    return limpio.length > 0 ? limpio : null;
  }
  return null;
}

export default async function VenderPaquetePage({
  searchParams,
}: {
  searchParams: Promise<{ paquete?: string | string[]; salida?: string | string[] }>;
}) {
  const user = await exigirModuloPanel("paquetes_turisticos");
  if (!user.cooperativa_id) redirect(INICIO);

  const params = await searchParams;
  const paqueteParam = primerParam(params.paquete);
  const salidaParam = primerParam(params.salida);

  const supabase = await createClient();
  const hoy = hoyVE();

  const [paquetesRes, salidasRes] = await Promise.all([
    supabase
      .from("paquetes")
      .select("*")
      .eq("cooperativa_id", user.cooperativa_id)
      .neq("estado", "ARCHIVADO")
      .order("titulo", { ascending: true })
      .limit(500),
    supabase
      .from("paquete_salidas")
      .select("*")
      .eq("cooperativa_id", user.cooperativa_id)
      .eq("estado", "DISPONIBLE")
      .gte("fecha_inicio", hoy)
      .gt("cupos_disponibles", 0)
      .order("fecha_inicio", { ascending: true })
      .order("hora_salida", { ascending: true })
      .limit(1000),
  ]);

  if (paquetesRes.error) {
    console.error("[VenderPaquetePage] paquetes:", paquetesRes.error);
  }
  if (salidasRes.error) {
    console.error("[VenderPaquetePage] salidas:", salidasRes.error);
  }

  const salidasPorPaquete = new Map<string, SalidaVentaPaquete[]>();
  for (const row of (salidasRes.data ?? []).filter(esObjeto)) {
    const s = normalizarSalidaPaquete(row);
    const lista = salidasPorPaquete.get(s.paquete_id) ?? [];
    lista.push({
      id: s.id,
      paquete_id: s.paquete_id,
      fecha_inicio: s.fecha_inicio,
      fecha_fin: s.fecha_fin,
      hora_salida: s.hora_salida,
      cupos_totales: s.cupos_totales,
      cupos_disponibles: s.cupos_disponibles,
      precio_override_usd: s.precio_override_usd,
      notas: s.notas,
    });
    salidasPorPaquete.set(s.paquete_id, lista);
  }

  const paquetes: PaqueteParaVenta[] = (paquetesRes.data ?? [])
    .filter(esObjeto)
    .map((row) => {
      const p = normalizarPaquete(row);
      return {
        id: p.id,
        titulo: p.titulo,
        ciudad_destino: p.ciudad_destino,
        estado_destino: p.estado_destino,
        punto_encuentro: p.punto_encuentro,
        tipo_duracion: p.tipo_duracion,
        duracion_dias: p.duracion_dias,
        duracion_noches: p.duracion_noches,
        precio_usd: p.precio_usd,
        fotos: p.fotos,
        estado: p.estado,
        salidas: salidasPorPaquete.get(p.id) ?? [],
      };
    });

  return (
    <>
      <MigaObjeto label="Vender paquete" />
      <Suspense
        fallback={
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 py-6">
            <Skeleton className="h-10 w-56" />
            <Skeleton className="h-44 w-full rounded-xl" />
            <Skeleton className="h-52 w-full rounded-xl" />
          </div>
        }
      >
        <VentaPaquetePagina
          paquetes={paquetes}
          paqueteIdInicial={paqueteParam}
          salidaIdInicial={salidaParam}
        />
      </Suspense>
    </>
  );
}
