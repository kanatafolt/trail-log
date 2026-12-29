import { defineConfig } from "vite";
export default defineConfig({
  base: "/trail-log/",
  server: {
    proxy: {
      "/api": { target: "http://127.0.0.1:8787", rewrite: (p) => p.slice(4) },
    },
  },
});
