import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const APP_VERSION = process.env.KHATWA_VERSION || pkg.version;

// Content-Security-Policy: بيمنع تحميل أو تشغيل أي script أو اتصال من برا الموقع.
// بيتحط في الـ build بس، لأن الـ dev server بتاع Vite محتاج inline scripts.
// (GitHub Pages مبيسمحش بـ headers، فبنحطه meta. frame-ancestors مبيشتغلش من meta.)
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'"
].join('; ');

const securityHeaders = {
  name: 'khatwa-security-meta',
  apply: 'build',
  transformIndexHtml: html => html.replace('<head>', `<head>\n  <meta http-equiv="Content-Security-Policy" content="${CSP}">\n  <meta name="referrer" content="no-referrer">`)
};

// base: './' عشان الابليكيشن يشتغل تحت أي مسار، زي username.github.io/khatwa/
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  build: { sourcemap: false },
  plugins: [
    react(),
    securityHeaders,
    VitePWA({
      // autoUpdate: أي نسخة جديدة على GitHub بتنزل لوحدها، من غير ما تغيّر أي رقم بإيدك
      registerType: 'autoUpdate',
      includeAssets: ['fonts/*.woff2', 'icons/*.png'],
      manifest: {
        name: 'خطوة · خطتك يوم بيوم',
        short_name: 'خطوة',
        description: 'خطط مذاكرة وعادات يومية، وبياناتك متشفرة على جهازك',
        lang: 'ar',
        dir: 'rtl',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,woff2}'] }
    })
  ]
});
