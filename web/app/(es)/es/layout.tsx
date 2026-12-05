import { RootShell, metadataFor } from "@/components/root-shell";

// Spanish lives at "/es", with its own <html lang="es">.
export const metadata = metadataFor("es");

export default function SpanishLayout({ children }: { children: React.ReactNode }) {
  return <RootShell lang="es">{children}</RootShell>;
}
