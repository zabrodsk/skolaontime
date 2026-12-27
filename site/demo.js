const el = (id) => document.getElementById(id)
const states = [
  ['B 204', 'Stejná učebna', 'Po fyzice zůstáváš v B 204.', 'Změnit učebnu'],
  ['A 308', 'Změna učebny', 'Angličtina · B 204 → A 308', 'Ukázat přesun'],
  ['A 308', 'Přesun do A 308', 'Angličtina · začátek v 10:50', 'Zkusit znovu'],
]
let index = 0
let start = Date.now()
function tick() {
  const remaining = Math.max(0, 462 - Math.floor((Date.now() - start) / 1000))
  const seconds = String(remaining % 60).padStart(2, '0')
  el('count').textContent = el('miniTime').textContent = Math.floor(remaining / 60) + ':' + seconds
  const time = 3000 - remaining
  document.querySelector('.clock').textContent = '10:' + Math.floor(time / 60)
}
el('action').onclick = () => {
  index = (index + 1) % states.length
  const [room, title, event, action] = states[index]
  el('room').textContent = el('mini').textContent = room
  el('title').textContent = title
  el('event').textContent = event
  el('action').textContent = action
  document.querySelector('.phone').classList.toggle('changed', index !== 0)
  if (index === 0) start = Date.now()
  tick()
}
setInterval(tick, 1000)
el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(el('cmd').innerText)
    el('copy').textContent = 'Zkopírováno'
  } catch {
    const selection = window.getSelection()
    selection.selectAllChildren(el('cmd'))
    el('copy').textContent = 'Příkazy jsou označené. Stiskni ⌘C.'
  }
}
