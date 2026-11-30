import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Content Security Policy: solo se permite ejecutar código propio. Excepciones:
// motor OCR (Tesseract, WebAssembly desde jsDelivr) y APIs públicas de códigos EAN.
// Se inyecta solo en la build (el servidor de desarrollo usa scripts inline).
// En producción con servidor propio, enviarla además como cabecera HTTP junto a
// frame-ancestors 'none' (no se puede declarar por <meta>).
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net",
  "worker-src 'self' blob: https://cdn.jsdelivr.net",
  "connect-src 'self' data: blob: https://cdn.jsdelivr.net https://tessdata.projectnaptha.com https://world.openproductsfacts.org https://api.upcitemdb.com",
  "img-src 'self' data: blob: https:",
  "style-src 'self' 'unsafe-inline'",
  "media-src 'self' blob: mediastream:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

function cspPlugin(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`)
    },
  }
}

// base './' -> rutas relativas: funciona en GitHub Pages (subcarpeta /repo/) y en Capacitor (APK)
export default defineConfig({
  base: './',
  plugins: [react(), cspPlugin()],
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
})
