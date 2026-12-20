"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bus, Check, CheckCircle, Compass, Copy, Plus, UploadSimple } from "@phosphor-icons/react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldGroup, FieldTitle } from "@/components/ui/field";
import { Campo, RifField } from "@/components/campos";
import { GrupoOpciones, OpcionTile } from "@/components/opcion-tile";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AvisoError } from "@/components/aviso-error";
import { createCooperativa } from "@/app/admin/(panel)/cooperativas/actions";
import { humanizeError } from "@/lib/errores";
import { avisarExito } from "@/lib/avisos";

const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** Enlace de invitación con botón de copiar (Nueva cooperativa e Invitar administrador). */
export function EnlaceInvitacion({ enlace }: { enlace: string }) {
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      setError(false);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setError(true);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 rounded-md bg-surface p-2 pl-3">
        <span className="min-w-0 flex-1 truncate text-[15px] text-foreground">{enlace}</span>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          onClick={copiar}
          aria-label={copiado ? "Enlace de invitación copiado" : "Copiar enlace de invitación"}
        >
          {copiado ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
      {error && <AvisoError>No pudimos copiar el enlace. Selecciónalo y cópialo a mano.</AvisoError>}
    </div>
  );
}

/** Pantalla de éxito dentro de un diálogo: `CheckCircle` + título + "Listo" (AD5-37). */
export function ExitoDialogo({
  titulo,
  descripcion,
  children,
  onListo,
}: {
  titulo: string;
  descripcion: string;
  children?: React.ReactNode;
  onListo(): void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <DialogHeader className="items-center text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-success-light">
          <CheckCircle className="size-7 text-success-text" weight="fill" aria-hidden />
        </div>
        <DialogTitle>{titulo}</DialogTitle>
        <DialogDescription>{descripcion}</DialogDescription>
      </DialogHeader>
      {children}
      <Button type="button" onClick={onListo} className="w-full">
        Listo
      </Button>
    </div>
  );
}

export function CreateCooperativaDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tipoAliado, setTipoAliado] = useState<"COOPERATIVA" | "AGENCIA_VIAJES">("COOPERATIVA");
  const [nombre, setNombre] = useState("");
  const [nombreError, setNombreError] = useState<string | null>(null);
  const [rif, setRif] = useState("");
  const [rifError, setRifError] = useState<string | null>(null);
  const [emailAdmin, setEmailAdmin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const esAgencia = tipoAliado === "AGENCIA_VIAJES";

  const resetForm = () => {
    setLogoPreview(null);
    setInviteLink(null);
    setTipoAliado("COOPERATIVA");
    setNombre("");
    setNombreError(null);
    setRif("");
    setRifError(null);
    setEmailAdmin("");
    setError(null);
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null);
    if (!file) {
      setLogoPreview(null);
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setError("El logo pesa más de 2 MB. Elige una imagen más liviana (PNG, JPG o WebP).");
      // El archivo rechazado no viaja con el formulario.
      e.target.value = "";
      setLogoPreview(null);
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setLogoPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    setRifError(null);
    setNombreError(null);
    setError(null);
    if (!nombre.trim()) {
      setNombreError(esAgencia ? "Escribe el nombre de la agencia." : "Escribe el nombre de la cooperativa.");
      document.getElementById("nombre")?.focus();
      return;
    }
    setLoading(true);
    const formData = new FormData(e.currentTarget);
    formData.set("tipo_aliado", tipoAliado);
    try {
      const res = await createCooperativa(formData);
      if (!res.success) {
        // Error del RIF junto al campo; el resto, dentro del diálogo.
        if (res.campo === "rif") {
          setRifError(res.error || "Revisa el RIF.");
          document.getElementById("rif")?.focus();
        } else {
          setError(res.error || (esAgencia ? "No pudimos crear la agencia. Intenta de nuevo." : "No pudimos crear la cooperativa. Intenta de nuevo."));
        }
        return;
      }
      if (res.aviso) toast.warning(res.aviso, { closeButton: true });
      else avisarExito(esAgencia ? "Agencia creada." : "Cooperativa creada.");
      router.refresh();
      if (res.invite_link) {
        setInviteLink(`${window.location.origin}${res.invite_link}`);
      } else {
        setOpen(false);
        resetForm();
      }
    } catch (err) {
      setError(humanizeError(err, esAgencia ? "crear la agencia" : "crear la cooperativa"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (loading) return;
        setOpen(v);
        if (!v) resetForm();
      }}
    >
      <DialogTrigger asChild>
        <Button size="lg">
          <Plus aria-hidden /> Nueva cooperativa
        </Button>
      </DialogTrigger>

      <DialogContent>
        {inviteLink ? (
          <ExitoDialogo
            titulo={esAgencia ? "Agencia creada" : "Cooperativa creada"}
            descripcion="Envía este enlace al administrador para que cree su cuenta. Vence en 48 horas."
            onListo={() => {
              setOpen(false);
              resetForm();
            }}
          >
            <EnlaceInvitacion enlace={inviteLink} />
          </ExitoDialogo>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
            <input type="hidden" name="tipo_aliado" value={tipoAliado} />

            <DialogHeader>
              <DialogTitle>{esAgencia ? "Nueva agencia de viajes" : "Nueva cooperativa"}</DialogTitle>
              <DialogDescription>Queda activa al crearla. Con el correo del administrador, te damos su invitación.</DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-4">
              <Avatar className="size-16 bg-surface">
                <AvatarImage src={logoPreview || ""} alt="Vista previa del logo" />
                <AvatarFallback className="bg-surface text-muted-foreground">
                  <UploadSimple className="size-6" aria-hidden />
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col items-start gap-1">
                <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={() => fileInputRef.current?.click()} disabled={loading}>
                  Subir logo
                </Button>
                <p className="text-[13px] text-muted-foreground">JPEG, PNG, WebP o GIF de hasta 2 MB.</p>
              </div>
              <input
                type="file"
                name="logo"
                ref={fileInputRef}
                onChange={handleLogoChange}
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                aria-label="Logo de la cooperativa"
              />
            </div>

            <FieldGroup className="gap-5">
              <Field>
                <FieldTitle>Tipo de aliado</FieldTitle>
                <GrupoOpciones etiqueta="Tipo de aliado" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <OpcionTile
                    seleccionado={tipoAliado === "COOPERATIVA"}
                    onSelect={() => {
                      setTipoAliado("COOPERATIVA");
                      if (nombreError) setNombreError(null);
                    }}
                    icono={Bus}
                    titulo="Cooperativa de transporte"
                    detalle="Pasajes de bus y encomiendas."
                    disabled={loading}
                  />
                  <OpcionTile
                    seleccionado={tipoAliado === "AGENCIA_VIAJES"}
                    onSelect={() => {
                      setTipoAliado("AGENCIA_VIAJES");
                      if (nombreError) setNombreError(null);
                    }}
                    icono={Compass}
                    titulo="Agencia de viajes"
                    detalle="Paquetes turísticos y cupos."
                    disabled={loading}
                  />
                </GrupoOpciones>
              </Field>

              <Campo
                id="nombre"
                name="nombre"
                label={esAgencia ? "Nombre de la agencia" : "Nombre de la cooperativa"}
                placeholder={esAgencia ? "Ej. Viajes Margarita" : "Ej. Expresos del Táchira"}
                maxLength={120}
                required
                enterKeyHint="next"
                value={nombre}
                onChange={(v) => {
                  setNombre(v);
                  if (nombreError) setNombreError(null);
                }}
                error={nombreError}
                disabled={loading}
              />

              <RifField
                id="rif"
                name="rif"
                required
                enterKeyHint="next"
                value={rif}
                onChange={(v) => {
                  setRif(v);
                  if (rifError) setRifError(null);
                }}
                error={rifError}
                disabled={loading}
              />

              <Campo
                id="email_admin"
                name="email_admin"
                label="Correo del administrador"
                opcional
                type="email"
                inputMode="email"
                placeholder={esAgencia ? "Ej. admin@agencia.com" : "Ej. admin@cooperativa.com"}
                maxLength={120}
                enterKeyHint="done"
                value={emailAdmin}
                onChange={setEmailAdmin}
                disabled={loading}
              />
            </FieldGroup>

            {error && <AvisoError>{error}</AvisoError>}

            <DialogFooter>
              <Button size="lg" type="button" variant="outline" onClick={() => setOpen(false)} disabled={loading}>
                Cancelar
              </Button>
              <Button size="lg" type="submit" disabled={loading} aria-busy={loading || undefined}>
                {loading && <Spinner size="sm" aria-hidden />}
                {loading ? "Creando…" : esAgencia ? "Crear agencia" : "Crear cooperativa"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
