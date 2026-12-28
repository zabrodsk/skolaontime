// Turns the built template into finished pages, so crawlers and slow phones get the content without JavaScript.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { address, brand, fill, pages } from './pages.mjs'

const dist = new URL('../dist/', import.meta.url)
let template = await readFile(new URL('index.html', dist), 'utf8')
// The main font is needed for the first paint. Fetch it together with the stylesheet that names it.
const fonts = (await readdir(new URL('assets/', dist))).filter((f) => /latin(-ext)?-wght-normal.*woff2$/.test(f))
if (fonts.length !== 2) throw new Error('Expected two preloadable fonts')
const preload = fonts.map((f) => `<link rel="preload" href="/assets/${f}" as="font" type="font/woff2" crossorigin>`).join('\n')
template = template.replace('<link rel="icon"', preload + '\n<link rel="icon"')

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' })
try {
  const { renderPage } = await vite.ssrLoadModule('/src/tools.tsx')
  for (const page of pages) {
    const folder = new URL(page.path, dist)
    await mkdir(folder, { recursive: true })
    await writeFile(new URL('index.html', folder), fill(template, page, renderPage(page.tool, page.system)))
  }
} finally {
  await vite.close()
}
// Without this file Cloudflare answers every unknown address with the home page and status 200.
const lost = { ...pages[0], title: 'Stránka nenalezena', h1: 'Tahle stránka neexistuje', lead: 'Možná se změnila adresa.', path: '404', faq: [], ad: false }
await writeFile(
  new URL('404.html', dist),
  fill(template, lost, '')
    .replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex">')
    .replace(/<link rel="canonical"[^>]*>\n|<meta (?:property="og|name="twitter)[^>]*>\n|<script [^>]*>.*?<\/script>\n/g, '')
    .replace(/<div id="app"[^>]*><\/div>\n<noscript>.*?<\/noscript>\n/, '')
    .replace(/<a class="skip".*?<\/a>\n/, ''),
)
await writeFile(new URL('robots.txt', dist), `User-agent: *\nAllow: /\n\nSitemap: ${brand.url}sitemap.xml\n`)
await writeFile(
  new URL('sitemap.xml', dist),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
    .map((p) => `<url><loc>${address(p)}</loc><lastmod>${p.updated}</lastmod></url>`)
    .join('\n')}\n</urlset>\n`,
)
console.log(`${pages.length} pages prerendered`)
