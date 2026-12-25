import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
    // Tests replace fetch, so any base URL works. Without this, a fresh clone with no .env fails.
    env: { VITE_API_BASE_URL: 'http://localhost:5000' },
  },
});
