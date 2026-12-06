// Captures the link-preview cards (og:image) from the dev-only /og page into public/og-{lang}.png.
// Usage: start `npm run dev`, then `npm run og` (set OG_ORIGIN if the dev server is not on localhost:3000).
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const origin = process.env.OG_ORIGIN ?? "http://localhost:3000";
const chrome = process.env.CHROME_PATH ?? [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find(existsSync);
if (!chrome) throw new Error("Chrome not found: set CHROME_PATH");

for (const lang of ["en", "es"]) {
  const out = fileURLToPath(new URL(`../public/og-${lang}.png`, import.meta.url));
  execFileSync(chrome, [
    "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1200,630",
    "--virtual-time-budget=15000", `--screenshot=${out}`, `${origin}/og/${lang}`,
  ], { stdio: "ignore" });
  console.log(`wrote public/og-${lang}.png`);
}
