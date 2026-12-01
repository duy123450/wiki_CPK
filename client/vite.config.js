import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { env } from 'node:process'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const buildPlugins = []

if (env.NODE_ENV === 'production') {
  const { default: obfuscator } = await import('rollup-plugin-obfuscator')
  buildPlugins.push(obfuscator({
    globalOptions: {
      compact: true,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 0.75,
      numbersToExpressions: true,
      simplify: true,
      stringArrayShuffle: true,
      splitStrings: true,
      stringArrayThreshold: 0.75,
      selfDefending: true,
    },
  }))
}

// Bundle analysis: run `ANALYZE=true npm run build` to generate stats.html
if (env.ANALYZE === 'true') {
  const { visualizer } = await import('rollup-plugin-visualizer')
  buildPlugins.push(visualizer({
    open: true,
    filename: 'stats.html',
    gzipSize: true,
  }))
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],

  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },

  optimizeDeps: {
    entries: ['index.html'],
  },

  css: {
    transformer: 'postcss',
    lightningcss: {
      targets: {
        safari: 14,
      },
    },
  },

  build: {
    cssMinify: 'lightningcss',
    cssTarget: 'safari14',
    sourcemap: false,
    reportCompressedSize: false,
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            return 'vendor'
          }
        },
      },
      plugins: buildPlugins,
    },
  },

  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
})
