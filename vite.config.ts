import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build`         → تطبيق PWA كامل (Service Worker + manifest) للنشر على أي استضافة HTTPS
// `npm run build:single`  → ملف HTML واحد مستقل للعرض السريع (بدون Service Worker)
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      single
        ? viteSingleFile()
        : VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['favicon.png', 'logo.png', 'icons/*.png'],
            manifest: {
              name: 'عيادتي - نظام إدارة العيادات والانتظار',
              short_name: 'عيادتي',
              description: 'تنظيم طوابير المراجعين: الاستقبال، شاشة الانتظار، وغرفة الطبيب',
              lang: 'ar',
              dir: 'rtl',
              start_url: './',
              scope: './',
              display: 'fullscreen',
              display_override: ['fullscreen', 'standalone', 'minimal-ui'],
              orientation: 'any',
              background_color: '#F8FAFC',
              theme_color: '#0284C7',
              categories: ['medical', 'productivity', 'business'],
              icons: [
                { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
              shortcuts: [
                { name: 'الاستقبال', url: './#/reception', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
                { name: 'شاشة الانتظار', url: './#/tv', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
                { name: 'غرفة الطبيب', url: './#/doctor', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
              ],
            },
            workbox: {
              globPatterns: ['**/*.{js,css,html,png,svg,woff,woff2,mp3}'],
              navigateFallback: 'index.html',
              cleanupOutdatedCaches: true,
              runtimeCaching: [
                {
                  // واجهات Supabase: الشبكة أولاً ثم الكاش عند الانقطاع (للقراءات فقط)
                  urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co') && url.pathname.startsWith('/rest/'),
                  handler: 'NetworkFirst',
                  method: 'GET',
                  options: { cacheName: 'supabase-rest', networkTimeoutSeconds: 4 },
                },
              ],
            },
            devOptions: { enabled: false },
          }),
    ],
    build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
  };
});
