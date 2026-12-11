// 봄과 여름을 한눈에 구별해 주는 것들.
//  - 봄: 나무 둘레의 개나리(서울의 시화), 흩날리는 벚꽃잎, 나비
//  - 여름: 해와 햇살, 나무 아래 짙은 그늘, 잠자리
import type { Palette } from './draw'
import { seeded } from './geometry'

/** 휘어진 가지에 노란 네잎꽃이 달린 개나리 한 무더기. (x, y) 는 밑동 */
export function drawForsythia(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, seed: number, palette: Palette) {
  const rand = seeded(seed)
  ctx.lineCap = 'round'
  for (let i = 0; i < 9; i++) {
    const reach = (i / 8 - 0.5) * 2 // -1(왼쪽) ~ 1(오른쪽)
    const end = { x: x + reach * size * (0.8 + rand() * 0.35), y: y - size * (0.2 + rand() * 0.45) }
    const top = { x: x + reach * size * 0.35, y: y - size * (0.75 + rand() * 0.4) }
    ctx.strokeStyle = palette.forsythiaStem
    ctx.lineWidth = Math.max(0.6, size * 0.035)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(top.x, top.y, end.x, end.y)
    ctx.stroke()
    for (let k = 0; k < 9; k++) {
      const t = 0.25 + (k / 8) * 0.75
      const u = 1 - t
      const fx = u * u * x + 2 * u * t * top.x + t * t * end.x + (rand() - 0.5) * 3
      const fy = u * u * y + 2 * u * t * top.y + t * t * end.y + (rand() - 0.5) * 3
      const turn = rand() * Math.PI
      ctx.fillStyle = palette.forsythia
      for (let petal = 0; petal < 4; petal++) {
        const a = turn + (petal * Math.PI) / 2
        ctx.beginPath()
        ctx.ellipse(fx + Math.cos(a) * size * 0.06, fy + Math.sin(a) * size * 0.06, size * 0.07, size * 0.032, a, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
}

export function drawSun(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, palette: Palette) {
  ctx.fillStyle = palette.sun
  for (const [scale, alpha] of [[1.9, 0.2], [1.4, 0.35], [1, 1]]) {
    ctx.globalAlpha = alpha
    ctx.beginPath()
    ctx.arc(x, y, r * scale, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  ctx.strokeStyle = palette.sun
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5
    ctx.moveTo(x + Math.cos(a) * r * 1.7, y + Math.sin(a) * r * 1.7)
    ctx.lineTo(x + Math.cos(a) * r * 2.3, y + Math.sin(a) * r * 2.3)
  }
  ctx.stroke()
}

/** 나무 아래의 짙은 그늘 */
export function drawShade(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, palette: Palette) {
  ctx.fillStyle = palette.shade
  ctx.globalAlpha = 0.2
  for (const scale of [1, 0.7]) {
    ctx.beginPath()
    ctx.ellipse(x, y + 7, radius * scale, 9 * scale, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

type Petal = { x: number; y: number; speed: number; phase: number; size: number }

export function createPetals(count: number, width: number, height: number) {
  const make = (y: number): Petal => ({ x: Math.random() * width, y, speed: 8 + Math.random() * 12, phase: Math.random() * Math.PI * 2, size: 1.8 + Math.random() * 1.6 })
  const petals = Array.from({ length: count }, () => make(Math.random() * height))
  let time = 0
  return {
    update(dt: number, wind: number) {
      time += dt
      petals.forEach((p, i) => {
        p.y += p.speed * dt
        p.x += (wind * 12 + Math.sin(time * 1.8 + p.phase) * 10) * dt
        if (p.y > height || p.x > width + 6) petals[i] = make(-4)
      })
    },
    draw(ctx: CanvasRenderingContext2D, palette: Palette) {
      ctx.fillStyle = palette.petal
      for (const p of petals) {
        ctx.beginPath()
        ctx.ellipse(p.x, p.y, p.size, p.size * (0.35 + 0.35 * Math.abs(Math.sin(time * 3 + p.phase))), time * 1.4 + p.phase, 0, Math.PI * 2)
        ctx.fill()
      }
    },
  }
}

// 나비 날개 한쪽(오른쪽). 몸이 (0,0), 위가 머리
const FORE_WING = 'M0.4 -2 C3 -9 10 -11 11.5 -7.5 C12.5 -4 7 -0.5 0.6 0.2 Z'
const HIND_WING = 'M0.5 0 C6 0 9.5 3 8 6.5 C6.5 9.5 2 8 0.4 2 Z'

/** 정해진 자리 둘레를 팔랑팔랑 맴도는 나비들. homes: [x, y] */
export function createButterflies(homes: [number, number][]) {
  let time = 0
  const fore = new Path2D(FORE_WING)
  const hind = new Path2D(HIND_WING)
  const at = (i: number, t: number): [number, number] => [
    homes[i][0] + Math.sin(t * 0.55 + i * 2) * 28 + Math.sin(t * 1.9 + i) * 6,
    homes[i][1] + Math.sin(t * 0.9 + i * 3) * 16 + Math.sin(t * 4.2 + i) * 3,
  ]
  return {
    update(dt: number) {
      time += dt
    },
    draw(ctx: CanvasRenderingContext2D, palette: Palette) {
      homes.forEach((_, i) => {
        const [x, y] = at(i, time)
        const [nextX] = at(i, time + 0.1)
        const open = 0.22 + 0.78 * Math.abs(Math.cos(time * 7.5 + i * 1.7)) // 날개를 접었다 편다
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(Math.max(-0.7, Math.min((nextX - x) * 0.25, 0.7))) // 가는 쪽으로 기운다
        for (const side of [-1, 1]) {
          ctx.save()
          ctx.scale(side * open, 1)
          for (const wing of [hind, fore]) {
            const color = i % 2 ? palette.butterflyBlue : palette.butterflyYellow
            const shade = ctx.createRadialGradient(0, 0, 1, 0, 0, 12)
            shade.addColorStop(0, palette.butterflyBody)
            shade.addColorStop(0.28, color)
            shade.addColorStop(0.72, color)
            shade.addColorStop(1, palette.butterflyEdge) // 날개 끝은 어둡게
            ctx.fillStyle = shade
            ctx.fill(wing)
          }
          // 날개맥과 흰 점
          ctx.strokeStyle = palette.butterflyEdge
          ctx.globalAlpha = 0.45
          ctx.lineWidth = 0.35
          ctx.beginPath()
          for (const [vx, vy] of [[9, -8], [10, -5], [7, -2], [7, 5], [4, 7]]) {
            ctx.moveTo(0.8, 0)
            ctx.quadraticCurveTo(vx * 0.5, vy * 0.3, vx, vy)
          }
          ctx.stroke()
          ctx.globalAlpha = 0.9
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.arc(9, -7.4, 0.7, 0, Math.PI * 2)
          ctx.arc(10.4, -5.6, 0.5, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalAlpha = 1
          ctx.restore()
        }
        // 몸통과 더듬이
        ctx.fillStyle = palette.butterflyBody
        ctx.beginPath()
        ctx.ellipse(0, 1.2, 0.9, 4.2, 0, 0, Math.PI * 2)
        ctx.arc(0, -3.4, 1.1, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = palette.butterflyBody
        ctx.lineWidth = 0.4
        ctx.beginPath()
        for (const side of [-1, 1]) {
          ctx.moveTo(side * 0.4, -4)
          ctx.quadraticCurveTo(side * 1.4, -8, side * 3.4, -9)
        }
        ctx.stroke()
        for (const side of [-1, 1]) {
          ctx.beginPath()
          ctx.arc(side * 3.4, -9, 0.55, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      })
    },
  }
}

const HOVER_SECONDS: [number, number] = [0.9, 2.4]
const DART_SECONDS = 0.6

/** 한곳에 떠 있다가 휙 옮겨 가는 고추잠자리들. areas: 잠자리마다 노는 곳 [left, top, right, bottom] */
export function createDragonflies(areas: [number, number, number, number][]) {
  const spot = ([left, top, right, bottom]: [number, number, number, number]) => ({ x: left + Math.random() * (right - left), y: top + Math.random() * (bottom - top) })
  const flies = areas.map((area) => {
    const start = spot(area)
    return { area, from: start, to: start, clock: 0, wait: Math.random() * HOVER_SECONDS[1], heading: Math.random() < 0.5 ? 0 : Math.PI }
  })
  let time = 0
  return {
    update(dt: number) {
      time += dt
      for (const f of flies) {
        f.clock += dt
        if (f.clock >= f.wait + DART_SECONDS) {
          f.from = f.to
          f.to = spot(f.area)
          f.clock = 0
          f.wait = HOVER_SECONDS[0] + Math.random() * (HOVER_SECONDS[1] - HOVER_SECONDS[0])
        }
        // 몸은 다음에 갈 방향을 향해 서서히 돌아선다
        const want = Math.atan2(f.to.y - f.from.y, f.to.x - f.from.x)
        if (f.to !== f.from) f.heading += Math.atan2(Math.sin(want - f.heading), Math.cos(want - f.heading)) * Math.min(dt * 6, 1)
      }
    },
    draw(ctx: CanvasRenderingContext2D, palette: Palette) {
      flies.forEach((f, i) => {
        // 기다리는 동안은 from 자리에 떠 있고, 끝에 to 로 빠르게 옮겨 간다
        const p = Math.max(0, Math.min((f.clock - f.wait) / DART_SECONDS, 1))
        const eased = p * p * (3 - 2 * p)
        ctx.save()
        ctx.translate(f.from.x + (f.to.x - f.from.x) * eased, f.from.y + (f.to.y - f.from.y) * eased + Math.sin(time * 5 + i) * 1.1)
        ctx.rotate(f.heading) // 머리가 +x

        // 길고 가는 투명 날개 두 쌍. 빠르게 떨려 살짝 흐릿하다
        for (const side of [-1, 1]) {
          for (const [rootX, sweep, length] of [[2, 0.12, 13], [-0.6, -0.28, 12]]) {
            const flutter = Math.sin(time * 38 + i + rootX) * 0.13
            ctx.save()
            ctx.translate(rootX, side * 1.2)
            ctx.rotate(side * (Math.PI / 2 + sweep + flutter))
            ctx.fillStyle = palette.dragonflyWing
            ctx.strokeStyle = palette.dragonflyVein
            ctx.lineWidth = 0.35
            ctx.globalAlpha = 0.55
            ctx.beginPath()
            ctx.ellipse(length / 2, 0, length / 2, 2.1, 0, 0, Math.PI * 2)
            ctx.fill()
            ctx.globalAlpha = 0.8
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(0, 0)
            ctx.lineTo(length * 0.92, 0)
            ctx.stroke()
            ctx.fillStyle = palette.dragonflyDark
            ctx.fillRect(length * 0.76, -1.5, 1.8, 0.9) // 날개 끝의 짙은 점
            ctx.restore()
          }
        }
        ctx.globalAlpha = 1

        // 뒤로 갈수록 가늘어지는 마디진 배
        for (let s = 0; s < 8; s++) {
          ctx.fillStyle = s % 2 ? palette.dragonflyDark : palette.dragonfly
          ctx.beginPath()
          ctx.ellipse(-2.6 - s * 1.9, 0, 1.25, 1.35 - s * 0.1, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        // 가슴, 머리, 큰 겹눈
        ctx.fillStyle = palette.dragonfly
        ctx.beginPath()
        ctx.ellipse(0.6, 0, 3, 2.1, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = palette.dragonflyDark
        for (const side of [-1, 1]) {
          ctx.beginPath()
          ctx.arc(4.2, side * 1.3, 1.5, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      })
    },
  }
}
