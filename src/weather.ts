/** Rain and petals, drawn over the whole page. Scenes set the targets; the canvas eases towards them. */
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

type Drop = { x: number; y: number; z: number }
type Petal = { x: number; y: number; vx: number; vy: number; r: number; spin: number; tilt: number; size: number; color: string; life: number }

const COLORS = ['#e8a9a1', '#d98d8c', '#f1d5d0', '#8e2f45', '#f4efe9']
export const target = { rain: 0.5, petals: 0 }

let burst: (x: number, y: number, count: number) => void = () => {}
export const petalBurst = (x: number, y: number, count = 90) => burst(x, y, count)

export function startWeather(canvas: HTMLCanvasElement) {
  if (reduced) return
  const ctx = canvas.getContext('2d')!
  let w = 0
  let h = 0
  let rain = 0
  const drops: Drop[] = []
  let petals: Petal[] = []

  const resize = () => {
    const dpr = Math.min(devicePixelRatio, 1.5)
    w = innerWidth
    h = innerHeight
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const count = Math.round(Math.min(620, (w * h) / 2300))
    while (drops.length < count) drops.push({ x: Math.random(), y: Math.random(), z: 0.35 + Math.random() * 0.65 })
    drops.length = count
  }
  addEventListener('resize', resize)
  resize()

  const petal = (x: number, y: number, vx: number, vy: number): Petal => ({
    x, y, vx, vy,
    r: Math.random() * 6.28,
    spin: (Math.random() - 0.5) * 2.4,
    tilt: Math.random() * 6.28,
    size: 5 + Math.random() * 9,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    life: 0,
  })

  burst = (x, y, count) => {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6
      const v = 160 + Math.random() * 460
      petals.push(petal(x, y, Math.cos(a) * v, Math.sin(a) * v))
    }
  }

  let last = performance.now()
  const frame = (now: number) => {
    requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    rain += (target.rain - rain) * Math.min(1, dt * 1.8)
    ctx.clearRect(0, 0, w, h)

    if (rain > 0.01) {
      const live = Math.round(drops.length * rain ** 1.4)
      ctx.lineCap = 'round'
      for (let i = 0; i < live; i++) {
        const d = drops[i]
        d.y += dt * (0.9 + d.z * 1.5)
        d.x -= dt * 0.07 * d.z
        if (d.y > 1.05) { d.y = -0.06; d.x = Math.random() * 1.1 }
        const len = 10 + d.z * 26 * (0.5 + rain * 1.1)
        const x = d.x * w
        const y = d.y * h
        ctx.strokeStyle = `rgba(190,208,224,${(0.06 + d.z * 0.22) * (0.45 + rain * 0.85)})`
        ctx.lineWidth = d.z * 1.3
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + len * 0.07, y - len)
        ctx.stroke()
      }
    }

    if (target.petals && Math.random() < dt * target.petals) petals.push(petal(Math.random() * w * 1.1, -20, -20, 40))
    for (const p of petals) {
      p.life += dt
      p.vx += (Math.sin(p.life * 1.7 + p.tilt) * 26 - p.vx) * dt * 1.6
      p.vy += (62 - p.vy) * dt * 1.6
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.r += p.spin * dt
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.r)
      ctx.scale(1, 0.35 + Math.abs(Math.cos(p.life * 1.9 + p.tilt)) * 0.65)
      ctx.globalAlpha = Math.min(1, p.life * 6) * 0.92
      ctx.fillStyle = p.color
      const s = p.size
      ctx.beginPath()
      ctx.moveTo(0, s)
      ctx.bezierCurveTo(-s * 1.1, s * 0.2, -s * 0.8, -s, 0, -s * 0.72)
      ctx.bezierCurveTo(s * 0.8, -s, s * 1.1, s * 0.2, 0, s)
      ctx.fill()
      ctx.restore()
    }
    petals = petals.filter((p) => p.y < h + 30)
  }
  requestAnimationFrame(frame)
}
