import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves this repository under /vitrineflow-/.
  // Locally and on other hosts, use the root path.
  base: process.env.GITHUB_ACTIONS === "true" ? "/vitrineflow-/" : "/"
});
