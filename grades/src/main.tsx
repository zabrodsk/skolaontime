import { render } from 'preact'
import '@fontsource-variable/instrument-sans'
import './style.css'
import { App } from './App.tsx'

const root = document.getElementById('app')!
root.textContent = ''
render(<App />, root)
