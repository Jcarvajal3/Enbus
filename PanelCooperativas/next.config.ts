import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: false,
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
