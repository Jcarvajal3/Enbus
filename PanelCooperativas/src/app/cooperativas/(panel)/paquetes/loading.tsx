import { TablaSkeleton } from "@/components/tabla-skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-6 sm:px-8">
      <TablaSkeleton columnas={5} conFiltros />
    </div>
  );
}
