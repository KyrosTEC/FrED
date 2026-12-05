import { RootShell, metadataFor } from "@/components/root-shell";

// English (default) lives at "/". Spanish has its own root layout in app/(es)/es.
export const metadata = metadataFor("en");

export default function EnglishLayout({ children }: { children: React.ReactNode }) {
  return <RootShell lang="en">{children}</RootShell>;
}
