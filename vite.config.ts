import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build also loads inside the Electron shell
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { environment: 'node' },
} as any);
