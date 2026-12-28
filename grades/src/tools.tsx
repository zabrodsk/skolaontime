// Used only at build time by scripts/prerender.mjs.
import { renderToString } from 'preact-render-to-string'
import { Tool } from './Tool.tsx'

export const renderPage = (tool: string, system?: string) => renderToString(<Tool tool={tool} system={system} />)
