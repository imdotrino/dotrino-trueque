import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { execSync } from 'node:child_process'
import prerender from '@dotrino/prerender/vite'
import pkg from './package.json' with { type: 'json' }

// base relativo: la app se sirve bajo el subdominio trueque.dotrino.com
// <meta name="commit"> con el hash del commit del build (CONVENCIONES-APPS §3).
function commitMeta () {
  let hash = 'dev'
  try { hash = execSync('git rev-parse --short HEAD').toString().trim() } catch { /* sin git */ }
  return {
    name: 'commit-meta',
    transformIndexHtml: (html) =>
      html.replace('</head>', `  <meta name="commit" content="${hash}" />
  </head>`),
  }
}

export default defineConfig({
  base: './',
  // La versión que la app anuncia a la otra punta (§14, src/services/proxy.js).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Los navegadores que cubría Vite 5 por defecto; Vite 7 deja fuera los de antes de 2022.
  build: { target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'] },
  // Los `dotrino-*` son Web Components (custom elements), no componentes Vue.
  plugins: [
    // El HTML llega con contenido para quien lo lee sin ejecutar JavaScript.
    prerender(), commitMeta(), vue({ template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('dotrino-') } } })]
})
