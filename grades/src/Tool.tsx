import { App } from './App.tsx'
import { Honours, Percent } from './Extra.tsx'

export function Tool({ tool, system }: { tool?: string; system?: string }) {
  if (tool === 'percent') return <Percent />
  if (tool === 'honours') return <Honours />
  return <App only={system === 'bakalari' || system === 'skolaonline' ? system : undefined} />
}
