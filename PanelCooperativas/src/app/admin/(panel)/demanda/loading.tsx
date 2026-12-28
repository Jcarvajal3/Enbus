import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TablaSkeleton } from "@/components/tabla-skeleton";

export default function AdminDemandaLoading() {
  return (
    <div className="flex w-full flex-col gap-8">
      <div className="flex flex-col gap-2" aria-hidden>
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} className="gap-3 px-4 py-4 md:gap-4 md:px-5 md:py-5">
            <div className="flex items-center gap-3">
              <Skeleton className="size-11 shrink-0 rounded-2xl" />
              <Skeleton className="h-4 w-28" />
            </div>
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-3.5 w-32" />
          </Card>
        ))}
      </div>

      <div className="flex flex-col gap-4" aria-hidden>
        <Skeleton className="h-11 w-full max-w-xl rounded-full" />
        <TablaSkeleton columnas={5} filas={5} />
      </div>
    </div>
  );
}
