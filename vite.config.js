import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  base: command === "build" ? "/dashboard/" : "/",
  server: { proxy: { "/api": "http://localhost:4000" } },
}));
