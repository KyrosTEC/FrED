"use client";

import { useEffect, useState } from "react";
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
      className="mt-2.5 rounded-md border border-[#4a5258]"
    >
      <ToggleGroupItem value="light" className="h-8 px-3 text-[13px] text-[#c9d0d4] data-[pressed]:bg-[#eef0f1] data-[pressed]:text-[#1f2326]">Claro</ToggleGroupItem>
      <ToggleGroupItem value="dark" className="h-8 px-3 text-[13px] text-[#c9d0d4] data-[pressed]:bg-[#eef0f1] data-[pressed]:text-[#1f2326]">Oscuro</ToggleGroupItem>
    </ToggleGroup>
  );
}
