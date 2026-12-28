import songFile from '../song.txt?raw'

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!

type Player = { play(): void; pause(): void; embed?: boolean }
type SpotifyController = { play(): void; resume(): void; pause(): void; addListener(e: string, f: (e: { data: { isPaused: boolean } }) => void): void }
type SpotifyApi = { createController(el: Element, options: object, ready: (c: SpotifyController) => void): void }

let playing = false
let ctx: AudioContext | null = null
let player: Player | null = null

const audio = () => {
  ctx ??= new AudioContext()
  void ctx.resume()
  return ctx
}

const songInFile = () =>
  songFile.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).at(-1) ?? ''

function setPlaying(on: boolean) {
  playing = on
  const button = $('[data-sound]')
  button.setAttribute('aria-pressed', String(on))
  button.classList.toggle('is-on', on)
  $('[data-sound-label]').textContent = on ? 'Sound on' : 'Sound off'
}

/** Soft rain made from filtered noise, used until a song is chosen. */
function rainPlayer(): Player {
  let gain: GainNode | null = null
  const build = () => {
    const a = audio()
    const buffer = a.createBuffer(2, a.sampleRate * 4, a.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = buffer.getChannelData(c)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    gain = a.createGain()
    gain.gain.value = 0
    gain.connect(a.destination)
    for (const [type, freq, level] of [['lowpass', 480, 0.5], ['bandpass', 2600, 0.12]] as const) {
      const source = a.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const filter = a.createBiquadFilter()
      filter.type = type
      filter.frequency.value = freq
      const g = a.createGain()
      g.gain.value = level
      source.connect(filter).connect(g).connect(gain)
      source.start()
    }
  }
  const fade = (to: number) => gain?.gain.setTargetAtTime(to, audio().currentTime, 0.7)
  return { play() { if (!gain) build(); fade(0.32) }, pause: () => fade(0) }
}

function filePlayer(url: string): Player {
  const el = new Audio(url)
  el.loop = true
  el.volume = 0.6
  el.preload = 'none'
  return { play: () => void el.play().catch(() => setPlaying(false)), pause: () => el.pause() }
}

function spotifyPlayer(type: string, id: string): Player {
  let controller: SpotifyController | null = null
  let wanted = false
  let started = false
  const start = () => { started ? controller?.resume() : controller?.play(); started = true }
  const w = window as unknown as { onSpotifyIframeApiReady: (api: SpotifyApi) => void }
  w.onSpotifyIframeApiReady = (spotify) =>
    spotify.createController($('[data-player-slot]'), { uri: `spotify:${type}:${id}`, width: '100%', height: 152 }, (c) => {
      controller = c
      c.addListener('playback_update', (e) => setPlaying(!e.data.isPaused))
      c.addListener('ready', () => { if (wanted) start() })
    })
  const script = document.createElement('script')
  script.src = 'https://open.spotify.com/embed/iframe-api/v1'
  script.async = true
  document.head.append(script)
  return { embed: true, play() { wanted = true; start() }, pause() { wanted = false; controller?.pause() } }
}

function youtubePlayer(id: string): Player {
  const frame = document.createElement('iframe')
  frame.title = 'Song'
  frame.allow = 'autoplay; encrypted-media'
  frame.referrerPolicy = 'strict-origin-when-cross-origin'
  frame.src = `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&loop=1&playlist=${id}&playsinline=1&rel=0`
  $('[data-player-slot]').append(frame)
  const send = (func: string) => frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), '*')
  return { embed: true, play: () => send('playVideo'), pause: () => send('pauseVideo') }
}

export function parseSong(url: string) {
  const spotify = /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode)\/([A-Za-z0-9]+)/.exec(url)
  if (spotify) return { kind: 'spotify' as const, type: spotify[1], id: spotify[2] }
  const youtube = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|music\.youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/.exec(url)
  if (youtube) return { kind: 'youtube' as const, id: youtube[1] }
  return url ? { kind: 'file' as const, url } : null
}

export function setupMusic(chosen: string) {
  const song = parseSong(chosen || songInFile())
  if (song?.kind === 'spotify') player = spotifyPlayer(song.type, song.id)
  else if (song?.kind === 'youtube') player = youtubePlayer(song.id)
  else if (song) player = filePlayer(song.url)
  else player = rainPlayer()

  const show = $('[data-show-player]')
  show.hidden = !player.embed
  show.addEventListener('click', () => {
    const open = $('[data-player]').classList.toggle('is-open')
    show.setAttribute('aria-expanded', String(open))
    show.textContent = open ? 'Hide player' : 'Show player'
  })
  $('[data-sound]').addEventListener('click', () => (playing ? pauseMusic() : playMusic()))
}

export function playMusic() {
  if (!player) return
  setPlaying(true)
  player.play()
}

export function pauseMusic() {
  setPlaying(false)
  player?.pause()
}

/** Stops the song while a video wish plays. Returns a function that brings it back. */
export function duckMusic() {
  if (!playing) return () => {}
  pauseMusic()
  return playMusic
}

/** “Happy birthday” on a small music box, only when sound is already on. */
export function musicBox() {
  if (!playing) return
  const a = audio()
  const out = a.createGain()
  out.gain.value = 0.22
  out.connect(a.destination)
  const [C, D, E, F, G, A, Bb, C2] = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 932.33, 1046.5]
  const tune: [number, number][] = [
    [C, 0.75], [C, 0.25], [D, 1], [C, 1], [F, 1], [E, 2],
    [C, 0.75], [C, 0.25], [D, 1], [C, 1], [G, 1], [F, 2],
    [C, 0.75], [C, 0.25], [C2, 1], [A, 1], [F, 1], [E, 1], [D, 1.5],
    [Bb, 0.75], [Bb, 0.25], [A, 1], [F, 1], [G, 1], [F, 3],
  ]
  let t = a.currentTime + 0.9
  for (const [freq, beats] of tune) {
    for (const [multiple, level] of [[1, 1], [3, 0.22], [5.4, 0.06]]) {
      const osc = a.createOscillator()
      const g = a.createGain()
      osc.frequency.value = freq * multiple
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(level, t + 0.006)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8 / multiple)
      osc.connect(g).connect(out)
      osc.start(t)
      osc.stop(t + 1.9)
    }
    t += beats * 0.48
  }
}
