import { render } from 'preact'
import { App } from './App'
import './styles/workbench-base.css'
import './styles.css'

function stylesReady(): Promise<void> {
  const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
  return Promise.all(
    links.map(
      (link) =>
        new Promise<void>((resolve) => {
          if (link.sheet) {
            resolve()
            return
          }
          link.addEventListener('load', () => resolve(), { once: true })
          link.addEventListener('error', () => resolve(), { once: true })
        }),
    ),
  ).then(() => undefined)
}

const root = document.getElementById('app')
if (!root) throw new Error('PackRunner root element is missing')

let booted = false
async function boot(): Promise<void> {
  if (booted) return
  await stylesReady()
  booted = true
  render(<App />, root as HTMLElement)
}

void boot()
