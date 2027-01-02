import { defineConfig, loadEnv, type Rollup } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { visualizer } from 'rollup-plugin-visualizer'

// Follow Rollup's static imports, including shared chunks, so a fresh install
// can launch the app and guest practice offline without downloading every tool.
const offlineScripts = new Set<string>()
const pwaConfig = VitePWA({
  registerType: 'autoUpdate',
  includeAssets: ['favicon.svg', 'pwa-192x192.png', 'pwa-512x512.png', 'logo-64.webp', 'logo-128.webp'],
  manifest: {
    name: 'LearningHub',
    short_name: 'LearningHub',
    description: 'LearningHub — learn programming, practise with quizzes, and track your progress.',
    theme_color: '#5543db',
    background_color: '#f7f8fc',
    display: 'standalone',
    scope: '/',
    start_url: '/',
    // Allow both portrait and landscape (tablets, foldables, desktop PWA).
    // 'portrait-primary' locked landscape users out of installed-app usage.
    orientation: 'any',
    icons: [
      {
        src: 'pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: 'pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Offline tutor',
        url: '/ai-tutor?local=1',
        description: 'Open lessons, quizzes and the graph lab',
      },
    ],
    categories: ['education', 'productivity'],
  },
  workbox: {
    inlineWorkboxRuntime: true,
    globPatterns: ['index.html', 'assets/*.{js,css,woff2}'],
    globIgnores: ['**/style-recovery-*.js', '**/firebase-auth-*.js'],
    manifestTransforms: [
      async entries => ({
        manifest: entries.filter(
          ({ url }) => !url.startsWith('assets/') || !url.endsWith('.js') || offlineScripts.has(url)
        ),
        warnings: [],
      }),
    ],
    runtimeCaching: [
      {
        urlPattern: ({ sameOrigin, url }) =>
          sameOrigin && /^\/assets\/[\w.-]+-[\w-]{8}\.js$/.test(url.pathname),
        handler: 'CacheFirst',
        options: {
          cacheName: 'learninghub-route-assets-v1',
          cacheableResponse: { statuses: [200] },
          plugins: [
            {
              cacheWillUpdate: async ({ response }) =>
                response.headers.get('content-type')?.toLowerCase().includes('javascript')
                  ? response
                  : null,
            },
          ],
          expiration: { maxEntries: 100, maxAgeSeconds: 30 * 86400 },
        },
      },
      {
        urlPattern: ({ sameOrigin, url }) =>
          sameOrigin && /\.(?:webp|png|svg|ico)$/i.test(url.pathname),
        handler: 'CacheFirst',
        options: {
          cacheName: 'learninghub-images-v1',
          cacheableResponse: { statuses: [200] },
          expiration: { maxEntries: 60, maxAgeSeconds: 30 * 86400 },
        },
      },
    ],
    cleanupOutdatedCaches: true,
    // Only application pages may fall back to index.html. API requests use the network.
    navigateFallbackDenylist: [
      /^\/studio(?:\/|\?|$)/,
      /^\/api(?:\/|\?|$)/,
      /^\/tests\/?(?:\?|$)/,
      /^\/tests?-a(?:-plus)?\.html(?:\?|$)/,
    ],
  },
})

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_API_TARGET || process.env.VITE_API_TARGET || 'http://127.0.0.1:5000'

  return {
    resolve: { dedupe: ['zod'] },
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(env.VITE_API_URL || '/api/v1'),
    },
    plugins: [
      react(),
      {
        name: 'preload-dm-sans-font',
        transformIndexHtml: {
          order: 'post',
          handler(html, ctx) {
            if (!ctx.bundle) return html
            const fontFile = Object.keys(ctx.bundle).find(
              name => name.includes('dm-sans-latin-wght-normal') && name.endsWith('.woff2')
            )
            if (!fontFile) return html
            return {
              html,
              tags: [
                {
                  tag: 'link',
                  attrs: {
                    rel: 'preload',
                    as: 'font',
                    type: 'font/woff2',
                    href: `/${fontFile}`,
                    crossorigin: '',
                  },
                  injectTo: 'head',
                },
              ],
            }
          },
        },
      },
      {
        name: 'offline-app-shell',
        generateBundle(_, bundle: Rollup.OutputBundle) {
          offlineScripts.clear()
          function include(file: string) {
            const chunk = bundle[file]
            if (chunk?.type !== 'chunk' || offlineScripts.has(file)) return
            offlineScripts.add(file)
            chunk.imports.forEach(include)
          }
          for (const chunk of Object.values(bundle)) {
            if (
              chunk.type === 'chunk' &&
              (chunk.isEntry ||
                [
                  'PracticePage',
                  'OfflinePage',
                  'TutorPage',
                  'GraphLab',
                  'ReviewPanel',
                  'CookieConsent',
                  'pwa-workbox',
                ].includes(chunk.name))
            ) {
              include(chunk.fileName)
            }
          }
        },
      },
      pwaConfig,
      process.env.ANALYZE === 'true' &&
        visualizer({
          open: false,
          gzipSize: true,
          brotliSize: true,
          filename: 'dist/stats.html',
        }),
      {
        name: 'health-endpoint',
        configureServer(server) {
          server.middlewares.use('/_health', (_req, res) => {
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ status: 'ok', version: '1.0.0' }))
          })
        },
      },
    ].filter(Boolean),
    test: {
      globals: true,
      environment: 'jsdom',
      pool: 'forks',
      fileParallelism: false,
      setupFiles: ['./src/test/setup.ts'],
      css: true,
      include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json', 'html'],
        exclude: [
          'node_modules/',
          'src/test/',
          'src/mocks/',
          '**/*.d.ts',
          '**/*.config.*',
          '**/types.ts',
        ],
        thresholds: {
          lines: 70,
          functions: 70,
          branches: 60,
          statements: 70,
        },
      },
    },
    esbuild: mode === 'production' ? { drop: ['console', 'debugger'] } : {},
    build: {
      target: 'es2022',
      modulePreload: {
        resolveDependencies(_filename, deps) {
          return deps.filter(
            dep =>
              !dep.includes('pdf-') &&
              !dep.includes('editor-') &&
              !dep.includes('charts-') &&
              !dep.includes('katex-') &&
              !dep.includes('sentry-') &&
              !dep.includes('firebase-')
          )
        },
      },
      // 500kB Vite default restored so bundle bloat is reported, not masked.
      // Run `ANALYZE=true npm run build` (visualizer → dist/stats.html) to inspect
      // which chunk regressed when this warning fires.
      chunkSizeWarningLimit: 500,
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.endsWith('/src/index.css?inline') ||
              id.endsWith('/src/welcome.css?inline') ||
              id.endsWith('/src/styles/motionTokens.css?inline')
            )
              return 'style-recovery'
            if (id.includes('node_modules')) {
              // Large libraries - separate chunks
              if (id.includes('framer-motion')) return 'animations'
              if (id.includes('lucide-react')) return 'icons'
              if (id.includes('highlight.js')) return 'highlight'
              if (
                id.includes('/@firebase/') ||
                id.includes('\\@firebase\\') ||
                id.includes('/firebase/') ||
                id.includes('\\firebase\\')
              )
                return 'firebase-auth'
              if (id.includes('recharts') || id.includes('victory-vendor') || id.includes('d3-'))
                return 'charts'
              if (id.includes('katex')) return 'katex'
              if (id.includes('jspdf')) return 'pdf-jspdf'
              if (id.includes('html2canvas') || id.includes('canvg')) return 'pdf-canvas'
              if (id.includes('@sentry')) return 'sentry'
              if (id.includes('zod')) return 'vendor-validation'

              // Code editor - split grammars/languages from core
              if (
                id.includes('codemirror') ||
                id.includes('@codemirror') ||
                id.includes('@uiw/react-codemirror')
              ) {
                if (
                  id.includes('@lezer/') ||
                  id.includes('lezer-') ||
                  (id.includes('language-') && !id.includes('language-data'))
                )
                  return 'editor-grammars'
                return 'editor-core'
              }
              if (id.includes('@lezer') || (id.includes('lezer') && !id.includes('lezer-')))
                return 'editor-grammars'

              // Core libraries - group react + zustand together to avoid store <-> react-core cycle
              if (
                id.includes('/react/') ||
                id.includes('\\react\\') ||
                id.includes('/react-dom/') ||
                id.includes('\\react-dom\\') ||
                id.includes('scheduler') ||
                id.includes('/zustand/') ||
                id.includes('\\zustand\\')
              )
                return 'react-core'
              if (
                id.includes('react-router-dom') ||
                id.includes('react-router') ||
                id.includes('@remix-run')
              )
                return 'router'
              if (id.includes('@tanstack/react-query') || id.includes('@tanstack/query-core'))
                return 'query'
              if (id.includes('socket.io-client')) return 'socket'
              if (id.includes('i18next') || id.includes('react-i18next')) return 'i18n'

              // Additional library splits for better caching
              if (id.includes('@tanstack/react-virtual')) return 'virtualization'
              if (id.includes('canvg')) return 'pdf-canvas'
              if (id.includes('react-helmet-async')) return 'seo'
              if (
                id.includes('class-variance-authority') ||
                id.includes('clsx') ||
                id.includes('tailwind-merge')
              )
                return 'styling-utils'
              if (id.includes('workbox')) return 'pwa-workbox'

              // Leave other dependencies with their importers. A single fallback
              // chunk pulls PDF, charts and Markdown into the landing page.
            }
          },
          chunkFileNames: 'assets/[name]-[hash].js',
          entryFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
        },
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-router-dom', 'framer-motion', 'lucide-react'],
    },
    server: {
      port: 3000,
      host: true,
      cors: true,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          secure: false,
          ws: true,
        },
        '/uploads': {
          target: apiTarget,
          changeOrigin: true,
          secure: false,
        },
        '/socket.io': {
          target: apiTarget,
          changeOrigin: true,
          ws: true,
        },
        '/ws': {
          target: apiTarget,
          changeOrigin: true,
          secure: false,
          ws: true,
        },
      },
      watch: {
        ignored: ['**/backend/**', '**/django_backend/**', '**/dist/**', '**/coverage/**'],
      },
    },
  }
})
