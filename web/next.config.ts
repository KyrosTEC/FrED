import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Everything runs in the browser, so the site is exported as static files (works on Vercel's free tier).
  output: "export",
  // `*.dev.tsx` files are pages only under `next dev`: the /og preview card is a tool, not part of the site.
  pageExtensions: process.env.NODE_ENV === "development" ? ["dev.tsx", "tsx", "ts"] : ["tsx", "ts"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
