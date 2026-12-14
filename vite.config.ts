/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import preact from '@preact/preset-vite'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA, type VitePWAOptions } from 'vite-plugin-pwa'

// Type-only: this config is compiled without the WebWorker lib. Erased at build; the runtimeCaching
// function below is serialised into the service worker, where `self` is the worker global.
declare const self: { location: { origin: string } }

// Served from the custom domain https://ebook.fiddle.vn/ (root path). public/CNAME pins the domain.
const base = process.env.BASE_PATH ?? '/'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string }

// Cloudflare Web Analytics (design.md, AC20). The token is public, not a secret. Only a token made of
// letters and digits is used, so it cannot break out of the attribute; anything else is ignored.
// Only the reader build lists this plugin: vite.deployer.config.ts does not.
const CF_BEACON_TOKEN_PATTERN = /^[A-Za-z0-9]+$/
function cfBeaconPlugin(): Plugin {
  let token = ''
  return {
    name: 'cf-web-analytics-beacon',
    configResolved(config) {
      const raw = config.env.VITE_CF_BEACON_TOKEN ?? ''
      token = CF_BEACON_TOKEN_PATTERN.test(raw) ? raw : ''
    },
    transformIndexHtml(html) {
      if (!token) return html
      const tag = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${token}"}'></script>`
      return html.includes('</body>') ? html.replace('</body>', () => `${tag}</body>`) : html + tag
    },
  }
}

// Service worker (Workbox) options, exported so tests/unit/vite-config-tts.test.ts can check them.
// The vendored g2p wasm (3.4 MB, src/tts/engines/vendor/vieneu-tts-web/dist) is kept out of the
// precache and cached at runtime in `tts-engine` (CacheFirst): design.md L, risk 7.
export const workboxOptions = {
  navigateFallback: 'index.html',
  // /quan-ly/ is a separate static page (the deployer); the app shell must not answer for it.
  navigateFallbackDenylist: [/^\/quan-ly(\/|$)/],
  maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
  globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,json}'],
  globIgnores: ['**/*.wasm'],
  // Add runtimeCaching entries only for remote resources named in design.md.
  runtimeCaching: [
    {
      // Workbox serialises this function into the SW: it must not reference outer variables.
      urlPattern: ({ url }) =>
        /^\/books\/[a-z0-9-]+\/cover\.jpg$/.test(url.pathname) && url.origin !== self.location.origin,
      handler: 'CacheFirst',
      options: {
        cacheName: 'covers',
        expiration: { maxEntries: 3000, maxAgeSeconds: 31536000 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    {
      // Vendored sea_g2p wasm, emitted as assets/sea_g2p_bg-<hash>.wasm (name matched, base path free).
      // Same-origin only; the hash in the name makes each build's file a distinct entry.
      urlPattern: ({ url }) =>
        url.origin === self.location.origin && /\/sea_g2p_bg-[^/]+\.wasm$/.test(url.pathname),
      handler: 'CacheFirst',
      options: {
        cacheName: 'tts-engine',
        expiration: { maxEntries: 4, maxAgeSeconds: 31536000 },
        cacheableResponse: { statuses: [200] },
      },
    },
  ],
} satisfies NonNullable<VitePWAOptions['workbox']>

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    target: 'es2022',
    // GitHub Pages serves the committed /docs folder of main (no CI).
    outDir: 'docs',
  },
  worker: { format: 'es' },
  optimizeDeps: {
    // onnxruntime-web locates its .wasm relative to its own module, which pre-bundling moves.
    exclude: ['foliate-js', 'onnxruntime-web'],
  },
  plugins: [
    preact(),
    tailwindcss(),
    cfBeaconPlugin(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Tủ truyện Fiddle',
        short_name: 'Tủ truyện Fiddle',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#faf6ee',
        theme_color: '#1f6f50',
        icons: [
          // Generated from public/favicon.svg by @vite-pwa/assets-generator (see scaffold.sh)
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: workboxOptions,
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}', 'tests/worker/**/*.test.ts', 'tests/deployer/**/*.test.{ts,tsx}'],
  },
})
