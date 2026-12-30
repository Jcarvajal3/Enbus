import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EnBus Prospector · Mini-CRM B2B & Extractor Venezuela",
  description:
    "Herramienta local gratuita de prospección B2B para captar cooperativas de transporte, agencias de viajes y traslados ejecutivos en Venezuela para enbusve.com.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className="min-h-screen bg-[#f6f4ef] text-[#0c1730] antialiased transition-colors dark:bg-[#090f1e] dark:text-slate-100">
        {children}
      </body>
    </html>
  );
}
