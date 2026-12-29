import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    // The browser only talks to Vite. API calls and WebSockets go on to the backend.
    proxy: {
      '/api': { target: 'http://localhost:3001', ws: true },
    },
  },
});
