import { readdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    {
      name: 'reject-public-csv',
      configResolved({ publicDir }) {
        if (publicDir && readdirSync(publicDir, { recursive: true }).some(name => /\.csv$/i.test(name))) {
          throw new Error('Remove CSV exports from public before starting Vite.');
        }
      },
    },
    react(),
  ],
  server: {
    port: 3000,
  },
});
