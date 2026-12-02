import { defineConfig, loadEnv } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { securityHeaders } from './security-headers.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const headers = securityHeaders(env.VITE_SUPABASE_URL);
  // the dev server needs to talk to Vite's own websocket and run unbundled code
  const devHeaders = { ...headers, 'Content-Security-Policy': headers['Content-Security-Policy'].replace("connect-src 'self'", "connect-src 'self' ws: http://localhost:*") };
  return {
    build: { target: 'es2022', sourcemap: false },
    server: { headers: devHeaders },
    preview: { headers },
    test: { testTimeout: 30000, hookTimeout: 60000 },
    plugins: [{
      name: 'static-host-headers',
      apply: 'build',
      closeBundle() {
        const body = '/*\n' + Object.entries(headers).map(([k, v]) => `  ${k}: ${v}`).join('\n') +
          '\n\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n';
        fs.writeFileSync(path.resolve('dist/_headers'), body);
      },
    }],
  };
});
