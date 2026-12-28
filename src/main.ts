import { api, ApiError, mediaUrl, upload, type Media, type Site, type Wish } from './api'
import { duckMusic, playMusic, setupMusic } from './music'
import { pauseScroll, playHero, refresh, resumeScroll, scrollTo, setupEyes, setupScenes, setupWall } from './scenes'
import { petalBurst, startWeather } from './weather'

const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!
const $$ = <T extends HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll<T>(s)]
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l18 10L4 22z"/></svg>'

function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children)
  return el
}

const site: Site = { wishesOpen: false, song: '', gallery: [], wishes: [], ameen: 0 }
let loadError = ''

/* Photos */
type Shot = { src: string; caption: string }

function lightbox(shots: Shot[], start: number) {
  const box = $<HTMLDialogElement>('.lightbox')
  let at = start
  const show = (step: number) => {
    at = (at + step + shots.length) % shots.length
    const img = $<HTMLImageElement>('img', box)
    img.src = shots[at].src
    img.alt = shots[at].caption || 'Photo of Mahirah'
    $('figcaption', box).textContent = shots[at].caption
  }
  show(0)
  $('.lb-prev', box).hidden = $('.lb-next', box).hidden = shots.length < 2
  $('.lb-prev', box).onclick = () => show(-1)
  $('.lb-next', box).onclick = () => show(1)
  box.onkeydown = (e) => {
    if (e.key === 'ArrowLeft') show(-1)
    if (e.key === 'ArrowRight') show(1)
  }
  let x = 0
  box.ontouchstart = (e) => { x = e.touches[0].clientX }
  box.ontouchend = (e) => {
    const moved = e.changedTouches[0].clientX - x
    if (Math.abs(moved) > 50 && shots.length > 1) show(moved > 0 ? -1 : 1)
  }
  openDialog(box)
}

function renderGallery() {
  const track = $('.track')
  const photos = site.gallery.filter((m) => m.kind === 'photo')
  const shots = photos.map((p) => ({ src: mediaUrl(p.id), caption: p.caption ?? '' }))
  photos.forEach((p, i) => {
    const img = make('img', { src: mediaUrl(p.id), alt: p.caption || 'Photo of Mahirah', loading: i < 3 ? 'eager' : 'lazy' })
    const button = make('button', { className: 'frame-img', type: 'button', onclick: () => lightbox(shots, i) }, img)
    const frame = make('figure', { className: 'frame' }, button)
    frame.style.setProperty('--r', String(p.width && p.height ? Math.min(1.8, Math.max(0.6, p.width / p.height)) : 0.8))
    if (p.caption) frame.append(make('figcaption', { textContent: p.caption }))
    track.append(frame)
  })
  // Six frames are always there. Flowers hold the places that don't have a photo yet.
  const flowers = ['rose', 'jasmine', 'almond', 'peony', 'moon', 'cat']
  for (let i = photos.length; i < 6; i++) {
    const frame = make('figure', { className: 'frame is-empty' }, make('div', { className: 'frame-img' }, make('img', { src: `/art/${flowers[i]}.webp`, alt: '' })))
    frame.style.setProperty('--r', String([0.8, 1.2, 0.75, 1, 1.35, 0.8][i]))
    if (!photos.length) frame.append(make('figcaption', { textContent: `Photo ${i + 1} goes here` }))
    track.append(frame)
  }
}

/* Video wishes */
type Clip = { id: string; from: string }
let clips: Clip[] = []
let unduck = () => {}

function showClip(index: number, play = false) {
  const clip = clips[index]
  const screen = $('.screen')
  unduck()
  unduck = () => {}
  const video = make('video', { src: `${mediaUrl(clip.id)}#t=0.1`, playsInline: true, preload: 'metadata' })
  const cover = make('button', { className: 'screen-play', type: 'button', innerHTML: PLAY }, make('span', { textContent: clip.from }))
  cover.setAttribute('aria-label', `Play the video: ${clip.from}`)
  const start = () => {
    cover.remove()
    video.controls = true
    unduck = duckMusic()
    void video.play()
    video.focus()
  }
  cover.addEventListener('click', start)
  video.addEventListener('ended', () => {
    unduck()
    unduck = () => {}
    if (clips.length > 1) showClip((index + 1) % clips.length)
  })
  screen.replaceChildren(video, cover)
  $$('.reel button').forEach((b, i) => b.setAttribute('aria-current', String(i === index)))
  if (play) start()
}

function renderFilm() {
  clips = [
    ...site.gallery.filter((m) => m.kind === 'video').map((m) => ({ id: m.id, from: m.caption || 'For Mahirah' })),
    ...site.wishes.flatMap((w) => w.media.filter((m) => m.kind === 'video').map((m) => ({ id: m.id, from: `From ${w.name}` }))),
  ].filter((clip, i, all) => all.findIndex((c) => c.id === clip.id) === i)
  const reel = $('.reel')
  reel.hidden = clips.length < 2
  if (!clips.length) {
    const empty = make('div', { className: 'screen-empty' }, make('p', { textContent: 'The first video wish will play right here.' }))
    if (site.wishesOpen) empty.append(make('button', { className: 'btn', type: 'button', textContent: 'Add a video wish', onclick: openWish }))
    return $('.screen').replaceChildren(empty)
  }
  reel.replaceChildren(
    ...clips.map((clip, i) =>
      make('button', { type: 'button', onclick: () => { showClip(i, true); $('.screen').scrollIntoView({ block: 'center', behavior: 'smooth' }) } },
        make('video', { src: `${mediaUrl(clip.id)}#t=0.1`, preload: 'metadata', muted: true, playsInline: true, tabIndex: -1 }),
        make('span', { textContent: clip.from }))),
  )
  showClip(0)
}

/* Wishes */
const PAGE = 24
let shown = PAGE
const columns = () => (innerWidth < 640 ? 1 : innerWidth < 1080 ? 2 : 3)

function wishMedia(wish: Wish, m: Media) {
  const photos = wish.media.filter((x) => x.kind === 'photo')
  const button = make('button', { type: 'button' })
  if (m.width && m.height) button.style.setProperty('--r', String(m.width / m.height))
  if (m.kind === 'photo') {
    button.append(make('img', { src: mediaUrl(m.id), alt: `Photo from ${wish.name}`, loading: 'lazy' }))
    button.onclick = () => lightbox(photos.map((p) => ({ src: mediaUrl(p.id), caption: `From ${wish.name}` })), photos.indexOf(m))
  } else {
    button.style.setProperty('--r', '16 / 9')
    button.innerHTML = PLAY
    button.prepend(make('video', { src: `${mediaUrl(m.id)}#t=0.1`, preload: 'metadata', muted: true, playsInline: true, tabIndex: -1 }))
    button.setAttribute('aria-label', `Play the video from ${wish.name}`)
    button.onclick = () => {
      scrollTo($('.film'))
      showClip(clips.findIndex((c) => c.id === m.id), true)
    }
  }
  return button
}

function wishCard(wish: Wish) {
  const card = make('article', { className: `wish${wish.message.length < 90 ? ' is-short' : ''}` })
  if (wish.media.length) card.append(make('div', { className: 'wish-media' }, ...wish.media.map((m) => wishMedia(wish, m))))
  card.append(make('div', { className: 'wish-text' }, make('p', { textContent: wish.message }), make('h3', { textContent: wish.name })))
  return card
}

function renderWishes() {
  const wall = $('.wall')
  const n = site.wishes.length
  $('[data-wish-count]').textContent = n ? `${n} ${n === 1 ? 'wish' : 'wishes'} so far` : ''
  $('[data-more]').hidden = n <= shown
  if (!n) {
    const text = loadError || (site.wishesOpen ? 'No wishes here yet. Yours can be the first one she reads.' : 'The wishes will gather here.')
    return wall.replaceChildren(make('p', { className: 'wall-empty', textContent: text }))
  }
  const count = columns()
  wall.style.setProperty('--cols', String(count))
  const cols = Array.from({ length: count }, () => make('div', { className: 'wall-col' }))
  site.wishes.slice(0, shown).forEach((w, i) => cols[i % count].append(wishCard(w)))
  wall.replaceChildren(...cols)
}

/* Dialogs */
function openDialog(dialog: HTMLDialogElement) {
  pauseScroll()
  document.documentElement.style.overflow = 'hidden'
  dialog.showModal()
}

for (const dialog of $$<HTMLDialogElement>('dialog')) {
  dialog.dataset.lenisPrevent = ''
  dialog.addEventListener('close', () => {
    document.documentElement.style.overflow = ''
    resumeScroll()
  })
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog && !dialog.matches('[data-busy]')) dialog.close()
  })
  for (const b of $$('[data-close]', dialog)) b.addEventListener('click', () => dialog.close())
}

const sheet = $<HTMLDialogElement>('[data-wish-dialog]')
const form = $<HTMLFormElement>('form', sheet)
let picked: { file: File; row: HTMLLIElement; id?: string }[] = []

function openWish() {
  form.hidden = false
  $('.sent').hidden = true
  openDialog(sheet)
}

$<HTMLInputElement>('#w-files').addEventListener('change', (e) => {
  const input = e.currentTarget as HTMLInputElement
  const error = $('.form-error', form)
  error.textContent = ''
  for (const file of input.files ?? []) {
    if (picked.length >= 6) { error.textContent = 'You can add up to 6 files.'; break }
    if (file.type.startsWith('video/') && file.size > 80 * 1024 * 1024) { error.textContent = `${file.name} is over 80 MB. Trim it or send a shorter one.`; continue }
    const row = make('li', {}, make('span', { textContent: file.name }))
    const remove = make('button', { type: 'button', className: 'icon-btn', innerHTML: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>' })
    remove.setAttribute('aria-label', `Remove ${file.name}`)
    remove.onclick = () => { picked = picked.filter((p) => p.row !== row); row.remove() }
    row.append(remove)
    $('.picked').append(row)
    picked.push({ file, row })
  }
  input.value = ''
})

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const data = new FormData(form)
  const name = String(data.get('name')).trim()
  const message = String(data.get('message')).trim()
  const error = $('.form-error', form)
  const button = $<HTMLButtonElement>('[type=submit]', form)
  error.textContent = ''
  if (data.get('website')) return
  if (!name || !message) {
    error.textContent = name ? 'Write a few words before you send it.' : 'Add your name so Mahirah knows who it’s from.'
    return $(name ? '#w-message' : '#w-name').focus()
  }
  button.disabled = true
  sheet.dataset.busy = ''
  try {
    for (const [i, item] of picked.entries()) {
      if (item.id) continue
      button.textContent = `Uploading ${i + 1} of ${picked.length}`
      item.id = await upload(item.file, (done) => item.row.style.setProperty('--done', String(done)))
    }
    button.textContent = 'Sending'
    const { wish, pending } = await api<{ wish: Wish; pending: boolean }>('/api/wishes', 'POST', { name, message, mediaIds: picked.map((p) => p.id) })
    form.reset()
    picked = []
    $('.picked').replaceChildren()
    form.hidden = true
    const sent = $('.sent')
    sent.hidden = false
    $('[data-sent-title]').textContent = `Thank you, ${name}.`
    $('[data-sent-text]').textContent = pending ? 'Your wish is safe. It will appear on the page once it has been checked.' : 'Your wish is on the page now, with everyone else’s.'
    $('[data-sent-title]').focus()
    if (!pending) {
      site.wishes.unshift(wish)
      renderWishes()
      if (wish.media.some((m) => m.kind === 'video')) renderFilm()
      setupWall()
      refresh()
      sheet.addEventListener('close', () => {
        scrollTo($('#wishes'))
        setTimeout(() => petalBurst(innerWidth / 2, innerHeight * 0.7, 60), 900)
      }, { once: true })
    }
  } catch (err) {
    error.textContent = err instanceof ApiError ? err.message : 'Something went wrong. Please try again.'
  } finally {
    button.disabled = false
    button.textContent = 'Send your wish'
    delete sheet.dataset.busy
  }
})
sheet.addEventListener('cancel', (e) => { if ('busy' in sheet.dataset) e.preventDefault() })

/* Ameen */
function setupAmeen() {
  const button = $<HTMLButtonElement>('[data-ameen]')
  const count = $('[data-ameen-count]')
  let said = false
  try { said = !!localStorage.getItem('ameen') } catch {}
  const show = () => {
    button.textContent = said ? 'Ameen' : 'Say Ameen'
    button.disabled = said
    count.textContent = site.ameen ? `Said ${site.ameen} ${site.ameen === 1 ? 'time' : 'times'}` : ''
  }
  button.addEventListener('click', async () => {
    said = true
    show()
    try {
      site.ameen = (await api<{ ameen: number }>('/api/ameen', 'POST')).ameen
      try { localStorage.setItem('ameen', '1') } catch {}
      const box = button.getBoundingClientRect()
      petalBurst(box.left + box.width / 2, box.top, 50)
    } catch {
      said = false
    }
    show()
    if (!said) count.textContent = 'That didn’t go through. Try once more.'
  })
  show()
}

/* Start */
setupEyes()
startWeather($<HTMLCanvasElement>('.weather'))
history.scrollRestoration = 'manual'

const ready = (async () => {
  try {
    Object.assign(site, await api<Site>('/api/site'))
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return location.reload()
    loadError = 'The wishes couldn’t load. Refresh the page to try again.'
  }
  setupMusic(site.song)
  for (const b of $$('[data-add-wish]')) {
    b.hidden = !site.wishesOpen
    b.addEventListener('click', openWish)
  }
  renderGallery()
  renderFilm()
  renderWishes()
  setupAmeen()
  setupScenes()
})()

let cols = columns()
addEventListener('resize', () => {
  if (cols === columns()) return
  cols = columns()
  renderWishes()
  setupWall()
  refresh()
})
$('[data-more]').addEventListener('click', () => {
  shown += PAGE
  renderWishes()
  setupWall()
  refresh()
})
$('[data-again]').addEventListener('click', () => scrollTo(0))

for (const button of $$<HTMLButtonElement>('[data-open]')) {
  button.addEventListener('click', async () => {
    $$<HTMLButtonElement>('[data-open]').forEach((b) => (b.disabled = true))
    await ready
    if (button.dataset.open === 'sound') playMusic()
    $('.intro').classList.add('is-open')
    document.body.classList.remove('is-closed')
    window.scrollTo(0, 0)
    refresh()
    resumeScroll()
    playHero()
  })
}
