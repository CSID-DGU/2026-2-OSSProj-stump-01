// 은행나무 한 그루의 모양(가지·잎 위치)을 만든다. 그리기(draw.ts)와 분리한 순수 함수.
// 좌표 기준: 줄기 밑동이 (0, 0), 위로 갈수록 y 가 작아진다(음수). 키는 약 175.
// 같은 seed 면 항상 같은 나무가 나온다.

export type Point = { x: number; y: number }
export type Segment = { x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; w0: number; w1: number; depth: number }
export type Leaf = Point & { size: number; rot: number; color: number; phase: number; front: boolean }
export type Tree = { segments: Segment[]; leaves: Leaf[]; perches: Point[] }

export const LEAF_COLORS = 4
const MAX_DEPTH = 3
const TRUNK_TOP = -78
const CLUSTER_RADIUS = 16 // 가지 끝 둘레에 잎이 퍼지는 정도

// 줄기에서 갈라지는 큰 가지: [시작 높이, 각도(도, -90 이 위), 길이, 굵기]
const MAIN_BRANCHES: [y: number, angle: number, length: number, width: number][] = [
  [-52, -160, 34, 7],
  [-62, -24, 36, 7],
  [-72, -132, 40, 7],
  [-76, -52, 40, 7],
  [TRUNK_TOP, -94, 46, 8],
]

export type Random = () => number

// 작은 시드 난수 (mulberry32)
export function seeded(seed: number): Random {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function pointOn(s: Segment, t: number): Point {
  const u = 1 - t
  return { x: u * u * s.x0 + 2 * u * t * s.cx + t * t * s.x1, y: u * u * s.y0 + 2 * u * t * s.cy + t * t * s.y1 }
}

function grow(segments: Segment[], rand: Random, from: Point, angle: number, length: number, width: number, depth: number) {
  const a = angle + (rand() - 0.5) * 0.2
  const x1 = from.x + Math.cos(a) * length
  const y1 = from.y + Math.sin(a) * length
  const bend = (rand() - 0.5) * length * 0.3
  const segment: Segment = {
    x0: from.x,
    y0: from.y,
    cx: (from.x + x1) / 2 - Math.sin(a) * bend,
    cy: (from.y + y1) / 2 + Math.cos(a) * bend,
    x1,
    y1,
    w0: width,
    w1: width * 0.62,
    depth,
  }
  segments.push(segment)
  if (depth >= MAX_DEPTH) return

  const children = depth === 1 ? 3 : 2
  for (let i = 0; i < children; i++) {
    // 첫 가지는 끝에서 이어 뻗고, 나머지는 중간에서 양옆으로 갈라진다
    const start = pointOn(segment, i === 0 ? 1 : 0.4 + rand() * 0.45)
    let childAngle = i === 0 ? a + (rand() - 0.5) * 0.45 : a + (i % 2 ? 1 : -1) * (0.5 + rand() * 0.5)
    childAngle += (-Math.PI / 2 - childAngle) * 0.14 // 은행나무처럼 위로 향하게
    grow(segments, rand, start, childAngle, length * (0.6 + rand() * 0.14), width * 0.58, depth + 1)
  }
}

/** spread: 가지 끝 둘레에 잎이 퍼지는 정도. 클수록 수관이 둥글고 풍성하다 */
export function createTree(seed: number, leafCount: number, leafSize: number, spread = CLUSTER_RADIUS): Tree {
  const rand = seeded(seed)
  const segments: Segment[] = [{ x0: 0, y0: 0, cx: -2, cy: TRUNK_TOP / 2, x1: 0, y1: TRUNK_TOP, w0: 16, w1: 9, depth: 0 }]
  for (const [y, degrees, length, width] of MAIN_BRANCHES) {
    grow(segments, rand, { x: -1, y }, (degrees * Math.PI) / 180, length, width, 1)
  }

  const anchors = segments.flatMap((s) => (s.depth >= 2 ? [pointOn(s, 0.55), pointOn(s, 1)] : s.depth === 1 ? [pointOn(s, 1)] : []))
  const leaves: Leaf[] = []
  for (let i = 0; i < leafCount; i++) {
    const anchor = anchors[i % anchors.length] // 모든 가지에 고르게
    const r = Math.sqrt(rand()) * spread
    const theta = rand() * Math.PI * 2
    leaves.push({
      x: anchor.x + Math.cos(theta) * r,
      y: anchor.y + Math.sin(theta) * r * 0.85,
      size: leafSize * (0.75 + rand() * 0.5),
      rot: (rand() - 0.5) * 2.2,
      color: Math.floor(rand() * LEAF_COLORS),
      phase: rand() * Math.PI * 2,
      front: rand() < 0.62,
    })
  }

  // 새가 앉을 수 있는 자리: 큰 가지의 끝 가까이
  const perches = segments.filter((s) => s.depth === 1 || s.depth === 2).map((s) => pointOn(s, 0.85))
  return { segments, leaves, perches }
}
