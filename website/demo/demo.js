// Keeps “Open full screen” on the scripted path — and wherever the visitor navigated inside it.
const demoFrame = document.querySelector('.demo-frame iframe')
const fullscreenLink = document.querySelector('.demo-fullscreen')

if (
  demoFrame instanceof HTMLIFrameElement &&
  fullscreenLink instanceof HTMLAnchorElement
) {
  const demoBase = new URL('app/', window.location.href).href
  const scenarioLinks = document.querySelectorAll('.demo-scenarios a[href]')
  let pendingDemoHref

  demoFrame.addEventListener('load', () => {
    pendingDemoHref = undefined
  })

  for (const link of scenarioLinks) {
    link.addEventListener('click', () => {
      for (const other of scenarioLinks) {
        const current = other === link
        other.classList.toggle('active', current)
        if (current) other.setAttribute('aria-current', 'true')
        else other.removeAttribute('aria-current')
      }
      pendingDemoHref = link.href
      fullscreenLink.href = link.href
    })
  }

  fullscreenLink.addEventListener('click', () => {
    if (pendingDemoHref) {
      fullscreenLink.href = pendingDemoHref
      return
    }

    let current
    try {
      current = demoFrame.contentWindow?.location.href
    } catch {
      current = undefined
    }
    if (current?.startsWith(demoBase)) fullscreenLink.href = current
  })
}
