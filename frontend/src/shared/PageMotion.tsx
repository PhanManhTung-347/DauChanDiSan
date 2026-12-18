import { useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'
import './page-motion.css'

// Inside Suspense so a lazy route animates when ready, not while the loader is on screen.
export function PageMotion() {
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    const main = document.getElementById('noi-dung')
    if (!main || main.classList.contains('workspace-main') || !main.animate) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    if (motion.matches) return
    const running = new Set<Animation>()
    const seen = new WeakSet<Element>()
    function enter(node: Element, offset: number, delay: number) {
      const effect = node.animate([{ opacity: 0, translate: `0 ${offset}px` }, { opacity: 1, translate: '0 0' }], {
        duration: offset > 16 ? 560 : 350, delay, easing: 'cubic-bezier(.22,.75,.24,1)', fill: 'backwards',
      })
      running.add(effect)
      effect.onfinish = effect.oncancel = () => running.delete(effect)
    }
    if (pathname !== '/') enter(main, 12, 0)
    if (!('IntersectionObserver' in window)) return () => running.forEach(a => a.cancel())
    const observer = new IntersectionObserver(entries => {
      let order = 0
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        observer.unobserve(entry.target)
        if (entry.boundingClientRect.top > 0 && !entry.target.matches(':focus-within')) {
          enter(entry.target, 24, Math.min(order++, 3) * 65)
        }
      }
    }, { rootMargin: '0px 0px -3% 0px' })
    // Animate only visible covers; never move their captions, badges or favorite buttons.
    const covers = '.place-card .place-cover img, .experience-card .experience-photo img, .td-cover img, .td-hero-photo img'
    const photos = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.classList.toggle('photo-in-view', entry.isIntersecting)
    })
    const selector = `[data-reveal], .passport-panel, .challenge-card, .mission-card, .ranking-tier, .ranking-all, .rv-section, .article-section, .home-section .fav-card-host, ${covers}`
    function watch(node: Element) {
      if (seen.has(node)) return
      seen.add(node)
      if (node.matches(covers)) photos.observe(node)
      else observer.observe(node)
    }
    main.querySelectorAll(selector).forEach(watch)
    const changes = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue
        if (node.matches(selector)) watch(node)
        node.querySelectorAll(selector).forEach(watch)
      }
    })
    changes.observe(main, { childList: true, subtree: true })
    function stop() {
      observer.disconnect()
      photos.disconnect()
      main?.querySelectorAll('.photo-in-view').forEach(img => img.classList.remove('photo-in-view'))
      changes.disconnect()
      running.forEach(a => a.cancel())
      motion.removeEventListener('change', stop)
    }
    motion.addEventListener('change', stop)
    return stop
  }, [pathname])
  return null
}
