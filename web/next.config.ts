import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Everything runs in the browser, so the site is exported as static files (works on Vercel's free tier).
  output: "export",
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
