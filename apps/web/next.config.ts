import fs from 'fs';
import path from 'path';
import type { NextConfig } from 'next';

/**
 * Next.js only reads .env files in apps/web, but this project keeps one .env at
 * the repo root. Read NEXT_PUBLIC_API_URL and API_PORT from there so the website
 * always calls the right API port.
 */
function rootEnv(): Record<string, string> {
  try {
    const text = fs.readFileSync(path.resolve(__dirname, '../../.env'), 'utf8');
    const out: Record<string, string> = {};
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && (m[1] === 'NEXT_PUBLIC_API_URL' || m[1] === 'API_PORT')) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
    return out;
  } catch {
    return {};
  }
}

const env = rootEnv();
// On Vercel the API is served from the same domain under /api, so the browser uses relative URLs ('').
const apiUrl =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.VERCEL ? '' : env.NEXT_PUBLIC_API_URL || `http://127.0.0.1:${process.env.API_PORT || env.API_PORT || 4100}`);

const nextConfig: NextConfig = {
  // Lets a production build be checked without touching the dev server's .next folder.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  env: {
    NEXT_PUBLIC_API_URL: apiUrl,
    // Serverless instances cannot share an in-memory event stream, so Vercel deployments poll instead.
    NEXT_PUBLIC_REALTIME_MODE: process.env.NEXT_PUBLIC_REALTIME_MODE || (process.env.VERCEL ? 'poll' : 'sse'),
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
        ],
      },
      {
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Service-Worker-Allowed', value: '/' }],
      },
    ];
  },
};

export default nextConfig;
