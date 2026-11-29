// Optional Vite setup (not used by the default `npm run dev`, which runs esbuild).
// After `npm install`, run `npm run dev:vite` to use Vite instead.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173 },
});
