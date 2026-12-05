"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Theme = "light" | "dark";

/** Light by default; the choice is saved in localStorage and applied before paint by the script in layout.tsx. */
export function ThemeToggle() {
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
      aria-label="Tema"
      className="h-9 rounded-full bg-card p-1 shadow-sm"
    >
      <ToggleGroupItem value="light" className="h-7 gap-1.5 rounded-full! px-3 text-[13px] data-[pressed]:bg-foreground data-[pressed]:text-background"><Sun className="size-3.5" aria-hidden />Claro</ToggleGroupItem>
      <ToggleGroupItem value="dark" className="h-7 gap-1.5 rounded-full! px-3 text-[13px] data-[pressed]:bg-foreground data-[pressed]:text-background"><Moon className="size-3.5" aria-hidden />Oscuro</ToggleGroupItem>
    </ToggleGroup>
  );
}
