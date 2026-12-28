import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const brand: Record<string, string> = JSON.parse(readFileSync(new URL('./brand.json', import.meta.url), 'utf8'))

export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  plugins: [
    {
      name: 'brand',
      transformIndexHtml: {
        order: 'pre',
        handler: (html, ctx) => {
          const page = html.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
            if (!brand[key]) throw new Error('Missing in brand.json: ' + key)
            return brand[key]
          })
          // The dev server injects inline scripts and a websocket, so the policy applies to builds.
          return ctx.server ? page.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '') : page
        },
      },
    },
  ],
})
