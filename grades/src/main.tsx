import { render } from 'preact'
import '@fontsource-variable/instrument-sans'
import './style.css'
import { Tool } from './Tool.tsx'

const root = document.getElementById('app')
if (root) {
  root.textContent = ''
  render(<Tool tool={root.dataset.tool} system={root.dataset.system} />, root)
}
