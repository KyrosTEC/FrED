import { OgCard } from "@/components/og-card";
import { LANGS, type Lang } from "@/lib/i18n";

// Development-only page (the .dev.tsx extension is a page only under `next dev`, see next.config.ts):
// the link-preview card at /og/en and /og/es, captured to public/og-{lang}.png by `npm run og`.
export const generateStaticParams = () => LANGS.map((lang) => ({ lang }));

export default async function OgPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OgCard lang={(lang === "es" ? "es" : "en") as Lang} />;
}
