import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Sans_Condensed } from "next/font/google";
import "./globals.css";
import "./figure.css";

const plex = IBM_Plex_Sans({ variable: "--font-sans", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const plexCond = IBM_Plex_Sans_Condensed({ variable: "--font-plex-condensed", subsets: ["latin"], weight: ["500", "600"] });

export const metadata: Metadata = {
  title: "FrED 2027 Kyros",
  description: "Propuesta del equipo Kyros. Gemelo digital de la FrED con monitor estadístico (Hotelling T² + EWMA) y diagnóstico de fallas. Hack-a-FrED 2027 · Data-FrED.",
};

// Applies the saved theme before paint (light by default) so there is no flash.
const themeScript = `try{var t=localStorage.getItem("fred-theme");if(t==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${plex.variable} ${plexCond.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
