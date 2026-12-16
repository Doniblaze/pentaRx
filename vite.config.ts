import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { checkPhoto } from './api/check';

function configurePhotoCheck(server: ViteDevServer | PreviewServer) {
  // Each Vite restart must read fresh settings. Assigning to process.env pins the previous key.
  const env = loadEnv(server.config.mode, server.config.envDir, 'OPENROUTER_');
  server.middlewares.use('/api/check', (req, res) => checkPhoto(req, res, env));
}

const app: Plugin = {
  name: 'pentarx',
  configureServer: configurePhotoCheck,
  configurePreviewServer: configurePhotoCheck,
  writeBundle({ dir }, bundle) {
    if (!dir) return;
    const files = [...Object.keys(bundle), ...readdirSync('public')].sort();
    const worker = readFileSync('sw.js', 'utf8');
    const revision = createHash('sha256').update(worker);
    for (const file of files) revision.update(file).update(readFileSync(join(dir, file)));
    writeFileSync(join(dir, 'sw.js'), worker
      .replace('__REVISION__', revision.digest('hex').slice(0, 14))
      .replace('__FILES__', JSON.stringify(files.map(file => '/' + file))));
  },
};

export default defineConfig({ plugins: [react(), app], worker: { format: 'es' } });
