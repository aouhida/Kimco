import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// The public address and publishable key may be baked in at build time (VITE_ variables).
// If they are not set, the app asks the server at start-up (/api/config).
const fromSecrets = (name: string) => JSON.stringify(process.env[`VITE_${name}`] ?? process.env[name] ?? "");

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    "import.meta.env.VITE_SUPABASE_URL": fromSecrets("SUPABASE_URL"),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": fromSecrets("SUPABASE_PUBLISHABLE_KEY"),
  },
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src"), "@shared": path.resolve(import.meta.dirname, "shared") } },
  build: { outDir: "dist/public", emptyOutDir: true, sourcemap: false },
  server: { host: "0.0.0.0", allowedHosts: true },
});
