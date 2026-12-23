import { defineConfig, loadEnv } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { securityHeaders } from './security-headers.js';

function version() {
  const sha =
    process.env.CF_PAGES_COMMIT_SHA ||
    (() => {
      try {
        return execSync('git rev-parse HEAD').toString().trim();
      } catch {
        return '';
      }
    })();
  return (sha ? sha.slice(0, 7) + ' · ' : '') + new Date().toISOString().slice(0, 10);
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const headers = securityHeaders(env.VITE_SUPABASE_URL);
  // the dev server needs to talk to Vite's own websocket and run unbundled code
  const devHeaders = {
    ...headers,
    'Content-Security-Policy': headers['Content-Security-Policy'].replace(
      "connect-src 'self'",
      "connect-src 'self' ws: http://localhost:*",
    ),
  };
  return {
    build: {
      target: 'es2022',
      // older phones don't know light-dark(): the build turns it into plain variables for them
      cssTarget: ['safari15.4', 'chrome107', 'firefox104'],
      sourcemap: false,
      assetsInlineLimit: (f) => (/\.(woff2?|ttf|otf)$/.test(f) ? false : undefined),
    },
    define: { __APP_VERSION__: JSON.stringify(version()) },
    server: { headers: devHeaders },
    preview: { headers },
    test: { testTimeout: 30000, hookTimeout: 60000 },
    plugins: [
      {
        name: 'static-host-headers',
        apply: 'build',
        closeBundle() {
          const body =
            '/*\n' +
            Object.entries(headers)
              .map(([k, v]) => `  ${k}: ${v}`)
              .join('\n') +
            '\n\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n';
          fs.writeFileSync(path.resolve('dist/_headers'), body);
        },
      },
    ],
  };
});
