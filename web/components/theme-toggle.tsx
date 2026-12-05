"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useT } from "@/lib/i18n";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Theme = "light" | "dark";

/** Light by default; the choice is saved in localStorage and applied before paint by the script in layout.tsx. */
export function ThemeToggle() {
  const t = useT();
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the theme the inline script applied
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);
  const apply = (t: Theme) => {
    setTheme(t);
    document.documentElement.classList.toggle("dark", t === "dark");
    try { localStorage.setItem("fred-theme", t); } catch {}
  };
  return (
    <ToggleGroup
      spacing={0}
      value={[theme]}
      onValueChange={(v: string[]) => v[0] && apply(v[0] as Theme)}
      aria-label={t.theme.group}
      className="h-9 rounded-full bg-card p-1 shadow-sm"
    >
      <ToggleGroupItem value="light" aria-label={t.theme.light} title={t.theme.light} className="size-7 rounded-full! p-0 data-[pressed]:bg-foreground data-[pressed]:text-background"><Sun className="size-4" aria-hidden /></ToggleGroupItem>
      <ToggleGroupItem value="dark" aria-label={t.theme.dark} title={t.theme.dark} className="size-7 rounded-full! p-0 data-[pressed]:bg-foreground data-[pressed]:text-background"><Moon className="size-4" aria-hidden /></ToggleGroupItem>
    </ToggleGroup>
  );
}
