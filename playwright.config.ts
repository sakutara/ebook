import { defineConfig, devices } from '@playwright/test'

// Same flag for the app build (webServer env) and for r2-mock.ts (test workers inherit this).
process.env.VITE_TTS_FAKE_VIENEU = '1'

const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: `http://localhost:4173${base}` },
  // Two servers: the production build of the app (real service worker) on 4173, and the local
  // deployer dev server on 5174. Deployer specs use the absolute http://localhost:5174/ URL.
  webServer: [
    {
      // Built into dist-e2e/, never docs/: this build points at the test R2 host and the fake
      // VieNeu engine, so it must not end up in the committed site.
      command:
        'npx tsc -b && npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port 4173 --strictPort',
      port: 4173,
      reuseExistingServer: false,
      env: {
        VITE_R2_BASE_URL: 'https://r2.test',
        VITE_TTS_FAKE_VIENEU: '1',
        VITE_DONATE_BANK: 'VCB',
        VITE_DONATE_ACCOUNT_NO: '0123456789',
        VITE_DONATE_ACCOUNT_NAME: 'NGUYEN VAN A',
        VITE_REQUEST_FORM_ID: 'test-form',
        VITE_REQUEST_ENTRY_TITLE: '111',
        VITE_REQUEST_ENTRY_AUTHOR: '222',
        VITE_REQUEST_ENTRY_KEY: '333',
        // Shell env wins over .env.local, so e2e never builds the real error-report form id.
        VITE_REPORT_FORM_ID: 'test-report-form',
        VITE_REPORT_ENTRY_BOOK: '444',
        VITE_REPORT_ENTRY_CHAPTER: '555',
        VITE_REPORT_ENTRY_CONTENT: '666',
      },
    },
    {
      command: 'npx vite --config vite.deployer.config.ts',
      port: 5174,
      reuseExistingServer: false,
      env: { VITE_R2_BASE_URL: 'https://r2.test' },
    },
  ],
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
})
