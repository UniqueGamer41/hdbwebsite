import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { musicBox } from './music'
import { petalBurst, reduced, target } from './weather'

gsap.registerPlugin(ScrollTrigger)
ScrollTrigger.config({ ignoreMobileResize: true })

const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!
const $$ = <T extends HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll<T>(s)]

let lenis: Lenis | null = null
export const refresh = () => ScrollTrigger.refresh()
export const pauseScroll = () => lenis?.stop()
export const resumeScroll = () => lenis?.start()
export function scrollTo(goal: HTMLElement | number, immediate = false) {
  if (lenis) lenis.scrollTo(goal, { duration: 2.2, immediate })
  else if (typeof goal === 'number') window.scrollTo(0, goal)
  else goal.scrollIntoView()
}

const setSky = (rain: number, stars: number) => {
  target.rain = rain
  document.documentElement.style.setProperty('--stars', String(stars))
}

function spans(el: HTMLElement, by: RegExp | '') {
  const text = el.textContent!.trim()
  el.setAttribute('aria-label', text)
  // Headings keep their full text for screen readers; the pieces are only for show.
  el.innerHTML = ''
  text.split(by).forEach((piece, i) => {
    if (i && by) el.append(' ')
    const s = document.createElement('span')
    s.textContent = piece
    s.style.display = 'inline-block'
    s.ariaHidden = 'true'
    el.append(s)
  })
  return [...el.children]
}

export function setupEyes() {
  const eye = (id: string) => `<svg viewBox="0 0 100 64" aria-hidden="true"><defs><radialGradient id="${id}"><stop offset="0" stop-color="#f7dd8a"/><stop offset=".55" stop-color="#d9a441"/><stop offset="1" stop-color="#6d4313"/></radialGradient><clipPath id="${id}c"><path d="M2 22C24 2 66-2 98 40 74 66 26 68 2 22Z"/></clipPath></defs><g clip-path="url(#${id}c)"><rect width="100" height="70" fill="url(#${id})"/><g class="pupil"><ellipse cx="52" cy="33" rx="9" ry="25" fill="#060608"/><circle cx="60" cy="21" r="4" fill="#fff"/></g></g></svg>`
  $$('[data-eyes]').forEach((el, i) => {
    el.classList.add('eyes')
    el.innerHTML = eye(`iris${i}a`) + eye(`iris${i}b`)
  })
  addEventListener('pointermove', (e) => {
    const x = (e.clientX / innerWidth - 0.5) * 26
    const y = (e.clientY / innerHeight - 0.5) * 12
    $$('.eyes svg').forEach((svg, i) => ($('.pupil', svg).style.transform = `translate(${i % 2 ? -x : x}px, ${y}px)`))
    const black = $('.beat-black h3').getBoundingClientRect()
    $('.beat-black').style.setProperty('--mx', `${e.clientX - black.left}px`)
    $('.beat-black').style.setProperty('--my', `${e.clientY - black.top}px`)
  }, { passive: true })
}

function stars() {
  for (const field of $$('.stars')) {
    for (let i = 0; i < 70; i++) {
      const s = document.createElement('i')
      const size = Math.random() ** 3 * 2.2 + 0.8
      s.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 100}%;width:${size}px;height:${size}px;opacity:${0.4 + Math.random() * 0.6};animation-delay:${-Math.random() * 8}s;animation-duration:${3 + Math.random() * 5}s`
      field.append(s)
    }
  }
}

/** Plays once, right after the page is opened. */
export function playHero() {
  gsap.timeline()
    .fromTo('.hero-land', { scale: 1.18 }, { scale: 1, duration: 3.6, ease: 'power3.out' }, 0)
    .fromTo('.hero-moon', { autoAlpha: 0, y: 90 }, { autoAlpha: 1, y: 0, duration: 3, ease: 'power3.out' }, 0.3)
    .fromTo('.hero-hb', { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 1.8, ease: 'power3.out' }, 0.8)
    .fromTo('.hero-name span', { autoAlpha: 0, yPercent: 55, rotate: 5 }, { autoAlpha: 1, yPercent: 0, rotate: 0, duration: 2.1, stagger: 0.11, ease: 'expo.out' }, 1)
}

function hero() {
  gsap.timeline({ scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom bottom', scrub: true } })
    .to('.hero-title', { yPercent: 46, scale: 0.94, duration: 0.5, ease: 'power1.in' }, 0)
    .to('.hero-title', { autoAlpha: 0, duration: 0.14 }, 0.36)
    .to('.hero-land img', { scale: 1.42, transformOrigin: '50% 78%', duration: 1, ease: 'none' }, 0)
    .to('.hero-moon', { yPercent: -60, xPercent: 30, duration: 1, ease: 'none' }, 0)
    .fromTo('.hero-line', { opacity: 0, y: 70 }, { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out' }, 0.48)
    .to('.hero-line', { opacity: 0, y: -60, duration: 0.18, ease: 'power1.in' }, 0.84)
    .to('.hero-land', { opacity: 0, duration: 0.2 }, 0.8)
}

const WICKS = [[37.6, 4], [43.4, 4.7], [49.9, 3.5], [56.6, 4.6], [62.4, 4.1]]

function cake() {
  const flames = $('.flames')
  const lit = WICKS.map(([x, y]) => {
    const f = document.createElement('i')
    f.className = 'flame'
    f.style.cssText = `left:${x}%;top:${y}%`
    flames.append(f)
    return f
  })
  const button = $<HTMLButtonElement>('[data-blow]')
  const line = $('[data-cake-line]')
  let blown = false
  let progress = 0
  const light = () => {
    let on = 0
    lit.forEach((f, i) => {
      const burning = !blown && progress > 0.32 + i * 0.045
      f.classList.toggle('is-lit', burning)
      if (burning) on++
    })
    $('.cake .stage').style.setProperty('--glow', String(on / lit.length))
  }
  button.addEventListener('click', () => {
    blown = !blown
    if (blown) {
      line.textContent = 'Ameen to whatever you just asked for.'
      button.textContent = 'Light them again'
      lit.forEach((f, i) => {
        setTimeout(() => {
          f.classList.remove('is-lit')
          const s = document.createElement('i')
          s.className = 'smoke'
          s.style.cssText = f.style.cssText
          flames.append(s)
          setTimeout(() => s.remove(), 3500)
        }, i * 90)
      })
      setTimeout(light, 500)
      const box = $('.cake-body').getBoundingClientRect()
      setTimeout(() => petalBurst(box.left + box.width / 2, box.top + box.height * 0.2), 650)
      musicBox()
    } else {
      line.textContent = 'Take your time. The candles will wait.'
      button.textContent = 'Blow out the candles'
      light()
    }
  })

  const bloom = { scale: 0.25, autoAlpha: 0 }
  const open = (rotate: number) => ({ scale: 1, autoAlpha: 1, rotation: rotate, duration: 0.3, ease: 'power2.out' })
  gsap.timeline({
    scrollTrigger: { trigger: '.cake', start: 'top bottom', end: 'bottom bottom', scrub: true, onUpdate: (s) => { progress = s.progress; light() } },
  })
    .fromTo('.cake-body', { yPercent: 40, scale: 0.72, autoAlpha: 0 }, { yPercent: 0, scale: 1, autoAlpha: 1, duration: 0.34, ease: 'power2.out' }, 0.12)
    .fromTo('.bloom-almond', { ...bloom, rotation: 40 }, open(0), 0.34)
    .fromTo('.bloom-rose', { ...bloom, rotation: -30 }, open(-7), 0.38)
    .fromTo('.bloom-jasmine', { ...bloom, rotation: -40 }, open(0), 0.42)
    .fromTo('.bloom-peony', { ...bloom, rotation: 34 }, open(9), 0.46)
    .fromTo('.cake-copy', { autoAlpha: 0, y: 60 }, { autoAlpha: 1, y: 0, duration: 0.14, ease: 'power2.out' }, 0.44)
    .to('.cake-copy', { autoAlpha: 0, y: -50, duration: 0.1 }, 0.88)
    .to('.bloom', { autoAlpha: 0, scale: 1.25, duration: 0.12 }, 0.88)
    .to('.cake-body', { autoAlpha: 0, scale: 1.12, yPercent: -7, duration: 0.12 }, 0.88)
}

function statements() {
  for (const el of $$('[data-scrub]')) {
    gsap.fromTo(spans(el, /\s+/), { opacity: 0.12, y: 14 }, {
      opacity: 1, y: 0, stagger: 0.5, ease: 'power1.out',
      scrollTrigger: { trigger: el, start: 'top 82%', end: 'center 38%', scrub: true },
    })
  }
}

function loves() {
  // [rain, stars] for each beat, in the order they appear in the page.
  const skies = [[0.25, 0.4], [1, 0], [0, 0], [0.2, 0.3], [0.45, 0.2], [0.12, 0.5], [0, 1]]
  let current = -1
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '.loves', start: 'top top', end: 'bottom bottom', scrub: true,
      onUpdate(s) {
        const beat = Math.min(6, Math.floor(s.progress * 7))
        if (beat === current || !s.isActive) return
        current = beat
        setSky(skies[beat][0], skies[beat][1])
        if (beat === 1 && !reduced) gsap.timeline().to('.flash', { opacity: 0.5, duration: 0.18 }).to('.flash', { opacity: 0, duration: 1.7, ease: 'power2.out' })
      },
      onToggle: () => (current = -1),
    },
  })
  $$('.beat').forEach((beat, i) => {
    tl.fromTo(beat, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.16 }, i + (i ? 0.06 : -0.02))
      .fromTo(beat.children, { yPercent: 40 }, { yPercent: 0, duration: 0.26, stagger: 0.04, ease: 'power2.out' }, i + 0.04)
      .to(beat, { autoAlpha: 0, y: -70, duration: 0.14, ease: 'power1.in' }, i + 0.86)
  })
  const visit = (sel: string, beat: number, from: gsap.TweenVars, to: gsap.TweenVars, away: gsap.TweenVars = from) =>
    tl.fromTo(sel, { autoAlpha: 0, ...from }, { autoAlpha: 1, ...to, duration: 0.32, ease: 'power3.out' }, beat + 0.02)
      .to(sel, { autoAlpha: 0, ...away, duration: 0.2, ease: 'power2.in' }, beat + 0.82)
  visit('.love-cat', 0, { xPercent: 85, rotation: 6 }, { xPercent: 0, rotation: 0 })
  tl.fromTo('.void', { opacity: 0 }, { opacity: 1, duration: 0.12 }, 1.94).to('.void', { opacity: 0, duration: 0.14 }, 2.92)
  visit('.love-eyes', 2, { y: 0 }, { y: 0 })
  visit('.love-panipuri', 3, { xPercent: -70, yPercent: -20, rotation: -70 }, { xPercent: 0, yPercent: 0, rotation: -8 })
  visit('.love-tea', 4, { yPercent: 90, rotation: -8 }, { yPercent: 0, rotation: 0 })
  visit('.love-mountains', 5, { yPercent: 55 }, { yPercent: 0 }, { yPercent: 12 })
  visit('.love-moon', 6, { yPercent: -45, xPercent: 30, rotation: -25 }, { yPercent: 0, xPercent: 0, rotation: 0 }, { yPercent: 10 })
  tl.set({}, {}, 7)
}

function moments() {
  const section = $('.moments')
  const track = $('.track')
  const distance = () => Math.max(0, track.scrollWidth - innerWidth)
  const size = () => (section.style.height = `${distance() + innerHeight * 1.05}px`)
  size()
  ScrollTrigger.addEventListener('refreshInit', size)
  const slide = gsap.to(track, {
    x: () => -distance(), ease: 'none',
    scrollTrigger: { trigger: section, start: 'top top', end: 'bottom bottom', scrub: true, invalidateOnRefresh: true },
  })
  for (const frame of $$('.frame', track)) {
    gsap.fromTo(frame, { '--px': '-6%' }, { '--px': '6%', ease: 'none', scrollTrigger: { trigger: frame, containerAnimation: slide, start: 'left right', end: 'right left', scrub: true } })
  }
  // Tabbing to a photo that is off to the side brings it into view.
  track.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement
    if (!el.matches(':focus-visible')) return
    $('.moments .stage').scrollLeft = 0
    const x = el.getBoundingClientRect().left - track.getBoundingClientRect().left
    scrollTo(section.offsetTop + Math.min(distance(), Math.max(0, x - innerWidth * 0.2)), true)
  })
}

export function setupWall() {
  $$('.wall-col').forEach((col, i) => {
    if (i % 3 !== 1) return
    gsap.fromTo(col, { y: 90 }, { y: -90, ease: 'none', scrollTrigger: { trigger: '.wall', start: 'top bottom', end: 'bottom top', scrub: true } })
  })
  for (const card of $$('.wish:not([data-seen])')) {
    card.dataset.seen = ''
    gsap.from(card, { autoAlpha: 0, y: 70, duration: 1.3, ease: 'power3.out', scrollTrigger: { trigger: card, start: 'top 94%' } })
  }
}

function filmAndPeeks() {
  gsap.fromTo('.screen', { scale: 0.52, autoAlpha: 0.25 }, { scale: 1, autoAlpha: 1, ease: 'power1.out', scrollTrigger: { trigger: '.screen', start: 'top 105%', end: 'center 55%', scrub: true } })
  for (const h of $$('.film h2, .wishes-head, .track-title')) {
    gsap.from(h, { autoAlpha: 0, y: 60, duration: 1.4, ease: 'power3.out', scrollTrigger: { trigger: h, start: 'top 85%' } })
  }
  const from: [string, gsap.TweenVars][] = [['.peek-tea', { xPercent: 110 }], ['.peek-panipuri', { xPercent: -70, rotation: -80 }], ['.peek-jasmine', { xPercent: 90 }]]
  for (const [sel, vars] of from) gsap.from(sel, { ...vars, ease: 'power2.out', scrollTrigger: { trigger: sel, start: 'top 95%', end: 'top 35%', scrub: 0.6 } })
}

function duas() {
  const items = $$('.dua')
  const tl = gsap.timeline({ scrollTrigger: { trigger: '.duas', start: 'top 60%', end: 'bottom bottom', scrub: true } })
  items.forEach((dua, i) => {
    const at = i * 1.25
    tl.fromTo(dua, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, ease: 'none' }, at)
      .fromTo($('img', dua), { scale: 1.26 }, { scale: 1.02, duration: 1.7, ease: 'none' }, at)
      .fromTo($('.dua-copy', dua).children, { autoAlpha: 0, y: 50 }, { autoAlpha: 1, y: 0, duration: 0.26, stagger: 0.07, ease: 'power2.out' }, at + 0.32)
    if (i < items.length - 1) tl.to($('.dua-copy', dua), { autoAlpha: 0, y: -40, duration: 0.2 }, at + 1.12).set(dua, { autoAlpha: 0 }, at + 1.66)
  })
  tl.to({}, { duration: 0.3 })
}

function morning() {
  gsap.fromTo('.dawn', { opacity: 0 }, { opacity: 1, ease: 'none', scrollTrigger: { trigger: '.morning', start: 'top 100%', end: 'top 10%', scrub: true } })
  gsap.from('.morning-inner > *', { autoAlpha: 0, y: 80, stagger: 0.12, duration: 1.6, ease: 'power3.out', scrollTrigger: { trigger: '.morning-inner', start: 'top 72%' } })
  gsap.from('.morning-cat', { xPercent: 100, duration: 1.8, ease: 'power3.out', scrollTrigger: { trigger: '.morning', start: 'bottom 125%', toggleActions: 'play none none reverse' } })
}

function skyAndClock() {
  for (const section of $$('[data-rain]')) {
    ScrollTrigger.create({
      trigger: section, start: 'top 55%', end: 'bottom 55%',
      onToggle(s) {
        target.petals = s.isActive && 'petals' in section.dataset ? 5 : 0
        if (s.isActive) setSky(Number(section.dataset.rain), Number(section.dataset.stars))
      },
    })
  }
  const clock = $('[data-clock]')
  const moon = $('.clock-moon')
  ScrollTrigger.create({
    start: 0, end: 'max',
    onUpdate(s) {
      // The page runs from midnight to 6:40, a little after sunrise.
      const minutes = Math.round(s.progress * 400)
      clock.textContent = `${Math.floor(minutes / 60) || 12}:${String(minutes % 60).padStart(2, '0')} am`
      moon.style.setProperty('--phase', s.progress.toFixed(3))
    },
  })
}

export function setupScenes() {
  if (!reduced) {
    lenis = new Lenis({ lerp: 0.09 })
    lenis.on('scroll', ScrollTrigger.update)
    gsap.ticker.add((time) => lenis!.raf(time * 1000))
    gsap.ticker.lagSmoothing(0)
    lenis.stop()
  }
  stars()
  spans($('[data-letters]'), '')
  hero()
  cake()
  statements()
  loves()
  moments()
  filmAndPeeks()
  setupWall()
  duas()
  morning()
  skyAndClock()
  void document.fonts.ready.then(refresh)
}
