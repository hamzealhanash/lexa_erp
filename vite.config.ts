import path from 'path'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const host = process.env.TAURI_DEV_HOST

// https://vite.dev/config/
export default defineConfig(() => {
  return {
    plugins: [
      react({
        babel: {
          plugins: [
            ["babel-plugin-react-compiler", { target: "19" }],
          ],
        },
      }),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./"),
        "@app": path.resolve(__dirname, "./src/frontend/App"),
        "@pages": path.resolve(__dirname, "./src/frontend/App/Pages"),
        "@hooks": path.resolve(__dirname, "./src/frontend/App/Hooks"),
        "@lib": path.resolve(__dirname, "./src/frontend/lib"),
        "@assets": path.resolve(__dirname, "./src/frontend/App/Assets"),
        "@context": path.resolve(__dirname, "./src/frontend/App/Contexts"),
        "@types": path.resolve(__dirname, "./src/global-types.d.ts"),
        "@userComponents": path.resolve(__dirname, "./src/frontend/App/Components"),
        "@components": path.resolve(__dirname, "./src/frontend/components"),
      },
    },
    clearScreen: false,
    base: './',
    build: {
      outDir: 'dist/frontend',
      target: 'es2022',
      minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
      sourcemap: !!process.env.TAURI_ENV_DEBUG,
    },
    server: {
      port: 5173,
      strictPort: true,
      host: host || false,
      hmr: host
        ? {
            protocol: 'ws',
            host,
            port: 1421,
          }
        : undefined,
      watch: {
        ignored: ['**/src-tauri/**'],
      },
    },
  }
})
