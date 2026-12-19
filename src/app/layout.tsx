import type { Metadata, Viewport } from "next";
import { Geist_Mono, Montserrat } from "next/font/google";
import "./globals.css";

/* Identidad de la Asociación Privada de Patronato: azul marino + dorado, Montserrat (como su logo). */

const montserrat = Montserrat({ variable: "--font-pat", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Asociación Privada de Patronato", template: "%s · Patronato" },
  description: "Talleres a bajo costo: manicurista, lashista, caritas pintadas, maquillaje y trenzas africanas. Callao – Lima.",
  icons: { icon: "/img/escudo.jpg", apple: "/img/escudo.jpg" },
};

export const viewport: Viewport = { themeColor: "#03234d" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${montserrat.variable} ${mono.variable} h-full`}>
      <body className="min-h-full font-[family-name:var(--font-pat)] [--pat-gold-soft:#f6ecd5] [--pat-gold:#c99a2e] [--pat-navy-2:#003573] [--pat-navy:#03234d]">
        {children}
      </body>
    </html>
  );
}
