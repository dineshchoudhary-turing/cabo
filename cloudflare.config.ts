import { bindings, defineConfig, exports } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'cabo',
    compatibilityDate: '2025-12-01',
    entrypoint: 'worker/index.ts',
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/ws/*'],
    },
    env: {
      ROOM: bindings.durableObject({ worker: 'cabo', exportName: 'Room' }),
    },
    exports: {
      Room: exports.durableObject({ storage: 'sqlite' }),
    },
  },
})
