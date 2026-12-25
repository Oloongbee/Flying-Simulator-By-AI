import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The build is inlined into one HTML file so the game also runs by double-clicking it (file://).
export default defineConfig({
    plugins: [viteSingleFile()],
    server: { port: 5178, strictPort: true, host: "127.0.0.1" },
    build: { target: "es2023", chunkSizeWarningLimit: 4000 },
});
