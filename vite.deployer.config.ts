import { defineConfig, loadEnv } from 'vite'
import preact from '@preact/preset-vite'
import tailwindcss from '@tailwindcss/vite'

// Fiddle Book Deployer. Not a PWA. `npm run build` publishes it to docs/quan-ly (https://ebook.fiddle.vn/quan-ly/),
// `npm run deployer` serves it locally.
export default defineConfig(({ mode, command }) => {
  // R2_SECRET has no VITE_ prefix, so Vite keeps it out of the app's import.meta.env. Only the
  // local dev server gets it, through define. A build is published publicly, so it never carries the code:
  // the owner types it on the page.
  // loadEnv resolves envDir from the cwd (the repo root when run via npm), so '.' reads the repo's .env files.
  const { R2_SECRET = '' } = command === 'serve' ? loadEnv(mode, '.', 'R2_SECRET') : {}
  return {
    root: 'deployer',
    base: command === 'build' ? '/quan-ly/' : '/',
    // Read VITE_* variables (e.g. VITE_R2_BASE_URL) from the app's .env files at the repo root.
    envDir: '..',
    define: {
      'import.meta.env.R2_SECRET': JSON.stringify(R2_SECRET),
    },
    plugins: [preact(), tailwindcss()],
    server: {
      port: 5174,
      strictPort: true,
      // The deployer imports ../../src/styles/app.css, which lives outside its root.
      fs: { allow: ['..'] },
    },
    build: {
      target: 'es2022',
      outDir: '../docs/quan-ly',
      emptyOutDir: true,
    },
  }
})
