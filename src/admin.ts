import { api, ApiError, mediaUrl, upload, type Media, type Wish } from './api'

type Settings = { siteLocked: boolean; hasPassword: boolean; wishesOpen: boolean; reviewFirst: boolean; songUrl: string; songMediaId: string }
type AdminMedia = Media & { inGallery: boolean }
type State = { settings: Settings; gallery: AdminMedia[]; wishes: (Omit<Wish, 'media'> & { hidden: boolean; media: AdminMedia[] })[] }

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!
const $$ = <T extends HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)]
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  Object.assign(node, props)
  node.append(...children)
  return node
}
let state: State

let timer = 0
function notify(text: string, error = false, stay = false) {
  const notice = $('.notice')
  notice.textContent = text
  notice.classList.toggle('is-error', error)
  clearTimeout(timer)
  if (!stay) timer = window.setTimeout(() => (notice.textContent = ''), error ? 8000 : 3500)
}

/** Runs a change, reloads the page data, and says what happened. */
async function run(work: () => Promise<unknown>, done: string) {
  try {
    await work()
    await load()
    notify(done)
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return showLogin()
    if (state) render()
    notify(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.', true)
  }
}

function confirmDelete(question: string) {
  const dialog = $<HTMLDialogElement>('.confirm')
  dialog.querySelector('p')!.textContent = question
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise<boolean>((done) => dialog.addEventListener('close', () => done(dialog.returnValue === 'yes'), { once: true }))
}
for (const b of $$<HTMLButtonElement>('.confirm button')) b.onclick = () => $<HTMLDialogElement>('.confirm').close(b.value)

const preview = (m: Media, alt: string) =>
  m.kind === 'video'
    ? el('video', { src: `${mediaUrl(m.id)}#t=0.1`, controls: true, preload: 'metadata', playsInline: true })
    : el('img', { src: mediaUrl(m.id), alt, loading: 'lazy' })

function render() {
  const { settings, gallery, wishes } = state
  for (const box of $$<HTMLInputElement>('[data-setting]')) box.checked = settings[box.dataset.setting as 'siteLocked']
  $('[data-password-label]').textContent = settings.hasPassword ? 'New visitor password' : 'Visitor password'
  $('[data-password-hint]').textContent = settings.hasPassword
    ? 'A password is saved. Saving a new one signs out everyone who used the old one.'
    : 'Save a password here first, then turn the switch on.'
  $<HTMLInputElement>('#song-url').value = settings.songUrl
  $('[data-song-now]').textContent = settings.songMediaId
    ? 'Playing the audio file you uploaded.'
    : settings.songUrl ? 'Playing the link below.' : 'No song chosen here, so the site uses song.txt, or soft rain when that’s empty.'
  $('[data-song-clear]').hidden = !settings.songMediaId && !settings.songUrl

  const list = $('.gallery')
  list.replaceChildren(...gallery.map((m, i) => {
    const caption = el('input', { type: 'text', value: m.caption ?? '', placeholder: 'Caption (optional)', maxLength: 140 })
    caption.setAttribute('aria-label', `Caption for item ${i + 1}`)
    caption.onchange = () => run(() => api(`/api/admin/media/${m.id}`, 'PATCH', { caption: caption.value }), 'Caption saved.')
    const move = (step: number, label: string, path: string) => {
      const b = el('button', { type: 'button', className: 'icon-btn', innerHTML: `<svg viewBox="0 0 24 24"><path d="${path}"/></svg>`, disabled: !gallery[i + step] })
      b.setAttribute('aria-label', label)
      b.onclick = () => {
        const ids = gallery.map((g) => g.id)
        ;[ids[i], ids[i + step]] = [ids[i + step], ids[i]]
        void run(() => api('/api/admin/gallery', 'PUT', { ids }), 'Order saved.')
      }
      return b
    }
    // Files that came with a wish stay in that wish; here they only leave the gallery.
    const owner = wishes.find((w) => w.media.some((x) => x.id === m.id))
    const remove = el('button', { type: 'button', className: 'danger', textContent: owner ? 'Take out' : 'Delete' })
    remove.onclick = async () => {
      if (owner) return run(() => api(`/api/admin/media/${m.id}`, 'PATCH', { inGallery: false }), 'Taken out of the gallery.')
      if (await confirmDelete(`Delete this ${m.kind}? You can’t undo this.`)) void run(() => api(`/api/admin/media/${m.id}`, 'DELETE'), 'Deleted.')
    }
    return el('li', {}, preview(m, m.caption || `Photo ${i + 1}`), caption,
      el('div', { className: 'tools' }, move(-1, 'Move earlier', 'M15 5l-7 7 7 7'), move(1, 'Move later', 'M9 5l7 7-7 7'), remove))
  }))
  if (!gallery.length) list.append(el('li', { className: 'empty', textContent: 'Nothing here yet. The site shows six flower frames until you add photos.' }))

  $('[data-count]').textContent = wishes.length ? `(${wishes.length})` : ''
  const wishList = $('.wish-list')
  wishList.replaceChildren(...wishes.map((w) => {
    const toggle = el('button', { type: 'button', className: 'btn-line', textContent: w.hidden ? 'Show' : 'Hide' })
    toggle.onclick = () => run(() => api(`/api/admin/wishes/${w.id}`, 'PATCH', { hidden: !w.hidden }), w.hidden ? 'The wish is on the site.' : 'The wish is hidden.')
    const remove = el('button', { type: 'button', className: 'danger', textContent: 'Delete wish' })
    remove.onclick = async () => {
      if (await confirmDelete(`Delete the wish from ${w.name}${w.media.length ? ' and its photos and videos' : ''}? You can’t undo this.`)) void run(() => api(`/api/admin/wishes/${w.id}`, 'DELETE'), 'Wish deleted.')
    }
    const thumbs = w.media.map((m) => {
      const feature = el('button', { type: 'button', textContent: m.inGallery ? 'Take out of gallery' : 'Add to gallery' })
      feature.onclick = () => run(() => (m.inGallery ? api(`/api/admin/media/${m.id}`, 'PATCH', { inGallery: false }) : api('/api/admin/gallery', 'POST', { ids: [m.id] })), m.inGallery ? 'Taken out of the gallery.' : 'Added to the gallery.')
      const drop = el('button', { type: 'button', textContent: 'Delete' })
      drop.onclick = async () => {
        if (await confirmDelete(`Delete this ${m.kind}? The wish itself stays.`)) void run(() => api(`/api/admin/media/${m.id}`, 'DELETE'), 'Deleted.')
      }
      return el('div', {}, preview(m, `From ${w.name}`), ...(m.kind === 'photo' ? [feature] : []), drop)
    })
    return el('li', { className: w.hidden ? 'is-hidden' : '' },
      el('div', { className: 'who' }, el('b', { textContent: w.name }), el('span', { textContent: `${new Date(w.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}${w.hidden ? ', hidden' : ''}` })),
      el('p', { className: 'message', textContent: w.message }),
      ...(thumbs.length ? [el('div', { className: 'thumbs' }, ...thumbs)] : []),
      el('div', { className: 'tools' }, toggle, remove))
  }))
  if (!wishes.length) wishList.append(el('li', { className: 'empty', textContent: 'No wishes yet. Share the link and they’ll show up here.' }))
}

async function load() {
  state = await api<State>('/api/admin/state')
  $('.login').hidden = true
  $('.panel').hidden = false
  render()
}

function showLogin() {
  $('.panel').hidden = true
  $('.login').hidden = false
  $('#passcode').focus()
}

$<HTMLFormElement>('.login').addEventListener('submit', async (e) => {
  e.preventDefault()
  const input = $<HTMLInputElement>('#passcode')
  const error = $('.login .form-error')
  error.textContent = ''
  try {
    await api('/api/admin/login', 'POST', { password: input.value })
    input.value = ''
    await load()
  } catch (err) {
    error.textContent = err instanceof ApiError ? err.message : 'Something went wrong. Please try again.'
    input.select()
  }
})

const settingDone: Record<string, [string, string]> = {
  wishesOpen: ['Visitors can add wishes.', 'New wishes are closed.'],
  reviewFirst: ['New wishes wait for you.', 'New wishes appear right away.'],
  siteLocked: ['Visitors now need the password.', 'Anyone with the link can open the site.'],
}
for (const box of $$<HTMLInputElement>('[data-setting]')) {
  box.onchange = () => run(() => api('/api/admin/settings', 'PUT', { [box.dataset.setting!]: box.checked }), settingDone[box.dataset.setting!][box.checked ? 0 : 1])
}
$('[data-password]').addEventListener('submit', (e) => {
  e.preventDefault()
  const input = $<HTMLInputElement>('#site-password')
  void run(async () => {
    await api('/api/admin/settings', 'PUT', { password: input.value })
    input.value = ''
  }, state.settings.siteLocked ? 'Password changed.' : 'Password saved. Turn the switch on to start asking for it.')
})
$('[data-song]').addEventListener('submit', (e) => {
  e.preventDefault()
  void run(() => api('/api/admin/settings', 'PUT', { songUrl: $<HTMLInputElement>('#song-url').value }), 'Song saved.')
})
$('[data-song-clear]').addEventListener('click', () => run(() => api('/api/admin/settings', 'PUT', { songUrl: '' }), 'Song removed.'))
$('[data-logout]').addEventListener('click', async () => {
  await api('/api/admin/logout', 'POST').catch(() => {})
  location.reload()
})

async function sendFiles(input: HTMLInputElement, use: (ids: string[]) => Promise<unknown>, done: string) {
  const files = [...(input.files ?? [])]
  input.value = ''
  if (!files.length) return
  await run(async () => {
    for (const [i, file] of files.entries()) {
      const label = files.length > 1 ? `Uploading ${i + 1} of ${files.length}` : `Uploading ${file.name}`
      notify(label, false, true)
      // Each file is saved as soon as it arrives, so one bad file doesn't lose the others.
      await use([await upload(file, (p) => notify(`${label}, ${Math.round(p * 100)}%`, false, true))])
    }
  }, done)
}
$('#gallery-files').addEventListener('change', (e) => sendFiles(e.currentTarget as HTMLInputElement, (ids) => api('/api/admin/gallery', 'POST', { ids }), 'Added to the site.'))
$('#song-file').addEventListener('change', (e) => sendFiles(e.currentTarget as HTMLInputElement, ([id]) => api('/api/admin/settings', 'PUT', { songMediaId: id }), 'Song uploaded.'))

load().catch((e) => {
  showLogin()
  if (!(e instanceof ApiError && e.status === 401)) $('.login .form-error').textContent = e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'
})
