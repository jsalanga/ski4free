import { defineConfig } from 'vite';
export default defineConfig({ server: { port: 5199, strictPort: true, watch: { ignored: ['**/data-raw/**','**/shots/**'] } }, build: { target: 'es2022', chunkSizeWarningLimit: 2500 } });
