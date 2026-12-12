import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite runs inside the Express process as middleware (see server/index.ts),
// so there is no separate dev server and no build step.
export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      ignored: ['**/storage/**', '**/.agents/**', '**/docs/**'],
    },
  },
});
