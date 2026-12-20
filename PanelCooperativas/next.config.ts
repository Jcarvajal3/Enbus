import type { NextConfig } from "next";

const RUTA_STORAGE_PUBLICO = "/storage/v1/object/public/**";

type PatronImagenRemota = {
  protocol: "http" | "https";
  hostname: string;
  port?: string;
  pathname: string;
};

function construirRemotePatterns(): PatronImagenRemota[] {
  const patrones: PatronImagenRemota[] = [
    {
      protocol: "https",
      hostname: "*.supabase.co",
      pathname: RUTA_STORAGE_PUBLICO,
    },
  ];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl) {
    try {
      const parsed = new URL(supabaseUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const protocol = parsed.protocol === "https:" ? "https" : "http";
        const yaExiste = patrones.some(
          (p) =>
            p.protocol === protocol &&
            p.hostname === parsed.hostname &&
            (p.port ?? "") === parsed.port &&
            p.pathname === RUTA_STORAGE_PUBLICO
        );
        if (!yaExiste) {
          patrones.push({
            protocol,
            hostname: parsed.hostname,
            ...(parsed.port ? { port: parsed.port } : {}),
            pathname: RUTA_STORAGE_PUBLICO,
          });
        }
      }
    } catch {
      // URL inválida en entorno: se conserva el patrón por defecto de *.supabase.co.
    }
  }

  return patrones;
}

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    remotePatterns: construirRemotePatterns(),
  },
  experimental: {
    agentUpgrade: "security",
    // Los logos (hasta 2 MB) se suben con Server Actions, cuyo límite por
    // defecto es 1 MB. 3 MB deja margen para el resto del FormData.
    serverActions: {
      bodySizeLimit: "3mb",
    },
    // Tree-shake barrel exports — eliminates unused icons/components from bundle
    optimizePackageImports: [
      "@phosphor-icons/react",
      "recharts",
      "sonner",
      "class-variance-authority",
    ],
  },
  // Login único (/ingresar): las pantallas de acceso viejas del panel y del admin quedan
  // como redirecciones (marcadores, PWA instaladas y correos ya enviados). La query pasa
  // tal cual (`?motivo=`, `?error=`, `?code=` del callback de Google).
  async redirects() {
    return [
      { source: "/cooperativas/login", destination: "/ingresar", permanent: true },
      { source: "/admin/login", destination: "/ingresar", permanent: true },
      { source: "/cooperativas/recuperar", destination: "/recuperar-clave", permanent: true },
      { source: "/cooperativas/restablecer", destination: "/restablecer-clave", permanent: true },
      { source: "/admin/auth/callback", destination: "/auth/callback", permanent: true },
    ];
  },
  // Strip console.log in production for smaller bundles
  compiler: {
    removeConsole:
      process.env.NODE_ENV === "production"
        ? { exclude: ["error", "warn"] }
        : false,
  },
};

export default nextConfig;
