// 나무 그림의 붓: 은행잎, 가지(나무껍질·눈), 보도, 까치. 모두 논리 좌표에 그린다.
import { pointOn, type Segment, type Tree } from './geometry'

export type Palette = {
  bark: string
  barkDark: string
  barkLight: string
  leaves: string[] // 앞쪽 잎 색 (LEAF_COLORS 개)
  leafBack: string // 뒤쪽 잎 색
  snow: string
  flake: string
  ground: string
  curb: string
  birdBlack: string
  birdBlue: string
  birdWhite: string
  forsythia: string
  forsythiaStem: string
  petal: string
  butterflyYellow: string
  butterflyBlue: string
  butterflyBody: string
  butterflyEdge: string
  sun: string
  shade: string
  dragonfly: string
  dragonflyWing: string
  dragonflyDark: string
  dragonflyVein: string
  sparrowBack: string
  sparrowCap: string
  sparrowBelly: string
  sparrowDark: string
}

// 부채꼴 은행잎 (가운데 0,0, 폭 24 · 높이 22)
const LEAF_PATH = 'M-0.7 11 L-0.7 3 C-4 3 -9 0 -12 -5 C-10 -9 -5 -11 -1.5 -9 L0 -4 L1.5 -9 C5 -11 10 -9 12 -5 C9 0 4 3 0.7 3 L0.7 11 Z'
const SPRITE_SCALE = 3

// 잎은 수백 장이라, 색마다 한 번만 그려 두고 이미지로 찍어 낸다
export function makeLeafSprite(color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 26 * SPRITE_SCALE
  canvas.height = 24 * SPRITE_SCALE
  const g = canvas.getContext('2d')!
  g.setTransform(SPRITE_SCALE, 0, 0, SPRITE_SCALE, 13 * SPRITE_SCALE, 12 * SPRITE_SCALE)
  g.fillStyle = color
  g.fill(new Path2D(LEAF_PATH))
  // 잎맥
  g.strokeStyle = 'rgba(80, 60, 10, 0.22)'
  g.lineWidth = 0.6
  g.beginPath()
  for (const x of [-8, -4, 4, 8]) {
    g.moveTo(0, 4)
    g.lineTo(x, -5)
  }
  g.stroke()
  return canvas
}

/** 잎 한 장. size 는 잎의 반폭, flip 은 -1~1 (떨어지며 뒤집히는 모습) */
export function drawLeaf(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement, x: number, y: number, size: number, rot: number, flip = 1) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.scale(flip, 1)
  ctx.drawImage(sprite, -size, -size * 0.92, size * 2, size * 1.84)
  ctx.restore()
}

// 밑동은 굵고 끝은 가는 휘어진 가지 하나
function fillSegment(ctx: CanvasRenderingContext2D, s: Segment) {
  const steps = 8
  const left: [number, number][] = []
  const right: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const p = pointOn(s, t)
    const a = pointOn(s, Math.max(0, t - 0.05))
    const b = pointOn(s, Math.min(1, t + 0.05))
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const nx = -(b.y - a.y) / len
    const ny = (b.x - a.x) / len
    const flare = s.depth === 0 ? Math.max(0, 0.18 - t) * 22 : 0 // 줄기 밑동은 살짝 퍼진다
    const half = (s.w0 + (s.w1 - s.w0) * t) / 2 + flare
    left.push([p.x + nx * half, p.y + ny * half])
    right.push([p.x - nx * half, p.y - ny * half])
  }
  ctx.beginPath()
  ctx.moveTo(...left[0])
  for (const p of left.slice(1)) ctx.lineTo(...p)
  for (const p of right.reverse()) ctx.lineTo(...p)
  ctx.closePath()
  ctx.fill()
}

export function drawWood(ctx: CanvasRenderingContext2D, tree: Tree, palette: Palette, snowy: boolean) {
  ctx.fillStyle = palette.bark
  for (const s of tree.segments) fillSegment(ctx, s)

  // 나무껍질 결: 줄기와 큰 가지에 어두운 줄과 밝은 줄
  ctx.lineCap = 'round'
  for (const s of tree.segments) {
    if (s.depth > 1) continue
    const lines = s.depth === 0 ? [-0.3, -0.05, 0.22] : [0]
    for (const [i, offset] of lines.entries()) {
      ctx.strokeStyle = i % 2 ? palette.barkLight : palette.barkDark
      ctx.lineWidth = s.depth === 0 ? 1.1 : 0.8
      ctx.setLineDash([7 + i * 3, 4])
      ctx.beginPath()
      ctx.moveTo(s.x0 + offset * s.w0, s.y0 - 4)
      ctx.quadraticCurveTo(s.cx + offset * s.w0 * 0.8, s.cy, s.x1 + offset * s.w1, s.y1)
      ctx.stroke()
    }
  }
  ctx.setLineDash([])

  if (!snowy) return
  // 눕거나 비스듬한 가지 위에 쌓인 눈
  ctx.strokeStyle = palette.snow
  for (const s of tree.segments) {
    if (s.depth === 0 || Math.abs(s.x1 - s.x0) < Math.abs(s.y1 - s.y0) * 0.35) continue
    ctx.lineWidth = Math.max(1.2, s.w1 * 0.7)
    ctx.beginPath()
    ctx.moveTo(s.x0, s.y0 - s.w0 * 0.45)
    ctx.quadraticCurveTo(s.cx, s.cy - (s.w0 + s.w1) * 0.26, s.x1, s.y1 - s.w1 * 0.45)
    ctx.stroke()
  }
}

/** 보도와 경계석. pitX 를 주면 그 자리에 가로수 보호틀을 그린다 */
export function drawGround(ctx: CanvasRenderingContext2D, width: number, height: number, groundY: number, palette: Palette, snowy: boolean, pitX?: number) {
  ctx.fillStyle = palette.ground
  ctx.fillRect(0, groundY, width, height - groundY)
  ctx.strokeStyle = palette.curb
  ctx.lineWidth = 0.6
  ctx.beginPath()
  for (let x = 14; x < width; x += 28) {
    ctx.moveTo(x, groundY + 3)
    ctx.lineTo(x - 8, height)
  }
  ctx.stroke()
  ctx.fillStyle = palette.curb
  ctx.fillRect(0, groundY - 2, width, 2.5)

  if (pitX !== undefined) {
    ctx.fillStyle = palette.barkDark
    ctx.beginPath()
    ctx.ellipse(pitX, groundY + 4, 34, 5.5, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = palette.curb
    ctx.lineWidth = 1.4
    ctx.stroke()
  }
  if (snowy) {
    ctx.fillStyle = palette.snow
    ctx.beginPath()
    ctx.moveTo(0, groundY + 3)
    for (let x = 0; x <= width; x += 20) ctx.quadraticCurveTo(x + 10, groundY - 3 - ((x / 20) % 3), x + 20, groundY + 2)
    ctx.lineTo(width, groundY + 5)
    ctx.lineTo(0, groundY + 5)
    ctx.fill()
  }
}

export type BirdPose = {
  x: number
  y: number // 발이 닿는 점
  facing: 1 | -1 // 1 이면 오른쪽을 본다
  flying: boolean
  wing: number // -1(내림) ~ 1(올림), 날 때만
  head: number // 머리 기울기(라디안)
}

/** 까치. 서울의 시조 */
export function drawMagpie(ctx: CanvasRenderingContext2D, pose: BirdPose, palette: Palette) {
  ctx.save()
  ctx.translate(pose.x, pose.y)
  ctx.scale(pose.facing, 1)

  if (!pose.flying) {
    ctx.strokeStyle = palette.birdBlack
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.moveTo(-2, -4)
    ctx.lineTo(-2.5, 0)
    ctx.moveTo(2, -4)
    ctx.lineTo(2.5, 0)
    ctx.stroke()
  }
  ctx.translate(0, -8)

  // 긴 꼬리
  ctx.fillStyle = palette.birdBlue
  ctx.beginPath()
  ctx.moveTo(-5, -1)
  ctx.lineTo(-20, pose.flying ? -1 : -5)
  ctx.lineTo(-19, pose.flying ? 3 : 0)
  ctx.lineTo(-4, 3.5)
  ctx.fill()

  // 몸통과 흰 배
  ctx.fillStyle = palette.birdBlack
  ctx.beginPath()
  ctx.ellipse(0, 0, 8, 5.2, -0.15, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = palette.birdWhite
  ctx.beginPath()
  ctx.ellipse(1.2, 2, 5.4, 2.9, -0.1, 0, Math.PI * 2)
  ctx.fill()

  // 머리
  ctx.save()
  ctx.translate(6.5, -3.5)
  ctx.rotate(pose.head)
  ctx.fillStyle = palette.birdBlack
  ctx.beginPath()
  ctx.arc(0, 0, 3.8, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(2.8, -1.4)
  ctx.lineTo(8, 0.4)
  ctx.lineTo(2.8, 1.8)
  ctx.fill()
  ctx.fillStyle = palette.birdWhite
  ctx.beginPath()
  ctx.arc(1.2, -0.9, 0.8, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 날개: 날 때는 위아래로 치고, 앉으면 접는다
  ctx.save()
  ctx.translate(0, -2)
  if (pose.flying) {
    ctx.scale(1, pose.wing)
    ctx.fillStyle = palette.birdBlue
    ctx.beginPath()
    ctx.moveTo(3, 0)
    ctx.quadraticCurveTo(-1, -17, -13, -15)
    ctx.quadraticCurveTo(-7, -8, -5, 1)
    ctx.fill()
    ctx.fillStyle = palette.birdWhite
    ctx.beginPath()
    ctx.ellipse(-3, -7, 2.2, 4, -0.5, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.fillStyle = palette.birdBlue
    ctx.beginPath()
    ctx.ellipse(-2.5, 1.5, 6.5, 3, 0.18, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = palette.birdWhite
    ctx.beginPath()
    ctx.ellipse(0, 0.8, 3.2, 1.2, 0.18, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  ctx.restore()
}
