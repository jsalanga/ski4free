import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Writes the offline service worker after each build, listing every shipped file with a content-based version. */
function offline(): Plugin {
  let out = 'dist';
  return {
    name: 'offline-sw', apply: 'build', configResolved(c) { out = join(c.root, c.build.outDir); },
    closeBundle() {
      rmSync(join(out, 'mountains/mock'), { recursive: true, force: true }); // synthetic test mountain
      const files: string[] = [], walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { walk(p); } else if (f !== 'sw.js') files.push(p); } }; walk(out);
      const h = createHash('sha256'); for (const f of files.sort()) h.update(f).update(readFileSync(f));
      const list = ['./', ...files.map(f => './' + relative(out, f).replaceAll('\\', '/'))];
      writeFileSync(join(out, 'sw.js'), readFileSync('src/pwa/sw.template.js', 'utf8').replace('__VERSION__', h.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(list)));
    },
  };
}
export default defineConfig({ base: './', plugins: [offline()], server: { port: 5199, strictPort: true, watch: { ignored: ['**/data-raw/**', '**/shots/**', '**/tools/**'] } }, build: { target: 'es2022', chunkSizeWarningLimit: 2500 } });
