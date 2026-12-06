import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Sans_Condensed } from "next/font/google";
import { DICTS, HOME, I18nProvider, LANG_KEY, type Lang } from "@/lib/i18n";
import "@/app/globals.css";
import "@/app/figure.css";

const plex = IBM_Plex_Sans({ variable: "--font-sans", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const plexCond = IBM_Plex_Sans_Condensed({ variable: "--font-plex-condensed", subsets: ["latin"], weight: ["500", "600"] });

/**
 * Absolute origin for share links and og:image. Set NEXT_PUBLIC_SITE_URL for a custom domain; on Vercel the
 * production domain is used automatically.
 */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL
  ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

const LOCALE: Record<Lang, string> = { en: "en_US", es: "es_MX" };

/** Title, description, the link between the two language versions and the link-preview card. */
export function metadataFor(lang: Lang): Metadata {
  const t = DICTS[lang], m = t.meta;
  const image = { url: `/og-${lang}.png`, width: 1200, height: 630, alt: t.og.alt };
  return {
    metadataBase: new URL(SITE_URL),
    title: m.title,
    description: m.description,
    alternates: { canonical: HOME[lang], languages: { en: HOME.en, es: HOME.es } },
    openGraph: {
      type: "website", siteName: "FrED 2027 Kyros", url: HOME[lang], title: m.title, description: m.description,
      locale: LOCALE[lang], alternateLocale: LOCALE[lang === "en" ? "es" : "en"], images: [image],
    },
    twitter: { card: "summary_large_image", title: m.title, description: m.description, images: [image] },
  };
}

// Before paint: apply the saved theme (light by default) and, on the English home, honour a saved Spanish choice.
const bootScript = (lang: Lang) =>
  `try{var t=localStorage.getItem("fred-theme");if(t==="dark")document.documentElement.classList.add("dark");` +
  (lang === "en" ? `if(localStorage.getItem("${LANG_KEY}")==="es"&&location.pathname==="/")location.replace("${HOME.es}");` : "") +
  `}catch(e){}`;

/** Root of one language: <html lang>, fonts, saved theme and the dictionary for everything inside. */
export function RootShell({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return (
    <html lang={lang} className={`${plex.variable} ${plexCond.variable} h-full antialiased`} suppressHydrationWarning>
      {/* eslint-disable-next-line @next/next/no-head-element -- this is the root layout of both languages (shared by app/(en) and app/(es)/es) */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript(lang) }} />
      </head>
      <body className="min-h-full">
        <I18nProvider lang={lang}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
