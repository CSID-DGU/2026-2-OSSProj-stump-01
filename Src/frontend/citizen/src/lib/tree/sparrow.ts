// 겨울 참새: 추워서 몸을 동그랗게 부풀리고 가지에 붙어 앉아 있다가, 가끔 고개를 돌리거나 폴짝인다.
import type { Palette } from './draw'

export type SparrowSpot = { x: number; y: number; facing: 1 | -1 } // y 는 발이 닿는 곳

const HOP_SECONDS = 0.35

function drawSparrow(ctx: CanvasRenderingContext2D, head: number, palette: Palette) {
  // 발
  ctx.strokeStyle = palette.sparrowDark
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.moveTo(-1.8, -2.5)
  ctx.lineTo(-2.2, 0)
  ctx.moveTo(2, -2.5)
  ctx.lineTo(2.4, 0)
  ctx.stroke()
  ctx.translate(0, -7)

  // 짧은 꼬리
  ctx.fillStyle = palette.sparrowDark
  ctx.beginPath()
  ctx.moveTo(-4, 0)
  ctx.lineTo(-12, -1.5)
  ctx.lineTo(-11, 2)
  ctx.lineTo(-4, 3)
  ctx.fill()

  // 동그란 몸: 등은 갈색, 배는 밝게
  ctx.fillStyle = palette.sparrowBack
  ctx.beginPath()
  ctx.ellipse(0, 0, 7, 6, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = palette.sparrowBelly
  ctx.beginPath()
  ctx.ellipse(1.6, 1.8, 5.2, 3.9, -0.15, 0, Math.PI * 2)
  ctx.fill()

  // 접은 날개와 줄무늬
  ctx.fillStyle = palette.sparrowCap
  ctx.beginPath()
  ctx.ellipse(-2.4, 0.2, 4.8, 2.8, 0.25, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = palette.sparrowDark
  ctx.lineWidth = 0.6
  ctx.beginPath()
  ctx.moveTo(-6, 0.2)
  ctx.lineTo(0.5, 1.2)
  ctx.moveTo(-5, 1.8)
  ctx.lineTo(0, 2.6)
  ctx.stroke()
  ctx.strokeStyle = palette.sparrowBelly
  ctx.beginPath()
  ctx.moveTo(-4.8, -1)
  ctx.lineTo(0, -0.4)
  ctx.stroke()

  // 머리: 밤색 모자, 흰 뺨의 검은 점, 검은 턱받이 (참새의 특징)
  ctx.translate(3.6, -4.2)
  ctx.rotate(head)
  ctx.fillStyle = palette.sparrowBelly
  ctx.beginPath()
  ctx.arc(0, 0, 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = palette.sparrowCap
  ctx.beginPath()
  ctx.arc(0, 0, 4, Math.PI * 0.95, Math.PI * 1.95)
  ctx.fill()
  ctx.fillStyle = palette.sparrowDark
  ctx.beginPath()
  ctx.arc(-0.4, 1, 1, 0, Math.PI * 2) // 뺨의 점
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(2.4, 2.4, 1.6, 1.3, 0.3, 0, Math.PI * 2) // 턱받이
  ctx.fill()
  ctx.beginPath()
  ctx.arc(1.8, -0.8, 0.75, 0, Math.PI * 2) // 눈
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(3.4, -0.6)
  ctx.lineTo(6.2, 0.6)
  ctx.lineTo(3.4, 1.6)
  ctx.fill() // 부리
}

export function createSparrows(spots: SparrowSpot[]) {
  const birds = spots.map((spot) => ({ spot, facing: spot.facing, clock: HOP_SECONDS, wait: 1 + Math.random() * 3, hop: false, head: 0 }))
  let time = 0
  return {
    update(dt: number) {
      time += dt
      for (const b of birds) {
        b.clock += dt
        b.wait -= dt
        if (b.wait > 0) continue
        const roll = Math.random()
        b.hop = roll < 0.4
        if (roll > 0.75) b.facing = b.facing === 1 ? -1 : 1
        b.head = roll >= 0.4 && roll <= 0.75 ? (Math.random() - 0.5) * 0.9 : 0
        b.clock = 0
        b.wait = 1.2 + Math.random() * 3
      }
    },
    draw(ctx: CanvasRenderingContext2D, palette: Palette) {
      birds.forEach((b, i) => {
        const lift = b.hop && b.clock < HOP_SECONDS ? Math.sin((b.clock / HOP_SECONDS) * Math.PI) * 4 : 0
        ctx.save()
        ctx.translate(b.spot.x, b.spot.y - lift)
        ctx.scale(b.facing, 1 + Math.sin(time * 2.2 + i * 2) * 0.025) // 숨 쉬듯 살짝
        drawSparrow(ctx, b.head, palette)
        ctx.restore()
      })
    },
  }
}
