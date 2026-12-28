import { defineConfig } from 'vite'
// @ts-expect-error plain JavaScript shared with the build script
import { fill, pageAt } from './scripts/pages.mjs'

export default defineConfig({
  base: '/',
  build: { target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  plugins: [
    {
      name: 'pages',
      // Dev fills the template per request. A build keeps the slots for scripts/prerender.mjs.
      transformIndexHtml: {
        order: 'pre',
        handler: (html, ctx) =>
          ctx.server
            ? // The dev server injects inline scripts and a websocket, so the policy applies to builds.
              fill(html, pageAt(ctx.originalUrl ?? '/')).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
            : html,
      },
    },
  ],
})
