// 움직이는 나무 장면: 바람에 흔들리는 잎, 떨어지는 은행잎, 눈, 까치.
//  - hero: 첫 화면의 큰 나무 한 그루 (까치가 날아온다)
//  - street: 로그인 화면의 네 계절 가로수 (입력에 방해되지 않게 잎과 눈만)
import { SEASONS, type Season } from '../seasons'
import { createBird } from './bird'
import { drawGround, drawLeaf, drawMagpie, drawWood, makeLeafSprite, type Palette } from './draw'
import { createButterflies, createDragonflies, createPetals, drawForsythia, drawShade, drawSun } from './extras'
import { createTree, pointOn, type Leaf, type Tree } from './geometry'
import { createSparrows, type SparrowSpot } from './sparrow'

export type Variant = 'hero' | 'street'

export const SCENE_SIZE: Record<Variant, { width: number; height: number; groundY: number }> = {
  hero: { width: 320, height: 220, groundY: 196 },
  street: { width: 320, height: 100, groundY: 84 },
}

/** 첫 화면에서 이름표를 묶는 끈의 높이(논리 좌표). IntroPage.css의 이름표 위치와 맞춘다 */
const STRING_Y = 88
const TREE_X = 112

// 계절별 잎 수·크기. 겨울에는 마지막 잎 몇 장이 남아 가끔 떨어진다
const LEAVES: Record<Season, { count: number; size: number; spread: number }> = {
  spring: { count: 360, size: 4, spread: 13 }, // 작은 새잎이 성겨 가지가 보인다
  summer: { count: 1500, size: 7.4, spread: 21 }, // 둥글고 빽빽하게
  autumn: { count: 820, size: 6.2, spread: 16 },
  winter: { count: 46, size: 5.4, spread: 16 },
}
// 잎이 떨어지는 간격(초). 없으면 떨어지지 않는다
const FALL_EVERY: Partial<Record<Season, number>> = { autumn: 0.45, winter: 2.6 }
const SETTLED_AT_START: Partial<Record<Season, number>> = { autumn: 40, winter: 7 }
const SETTLED_MAX = 70

type Planted = { tree: Tree; season: Season; x: number; scale: number; sprites: HTMLCanvasElement[]; back: HTMLCanvasElement; nextFall: number }
type Falling = { x: number; y: number; vx: number; vy: number; rot: number; spin: number; phase: number; size: number; sprite: HTMLCanvasElement; floor: number; scale: number }
type Flake = { x: number; y: number; r: number; speed: number; phase: number; left: number; right: number }

export function createScene(variant: Variant, season: Season, paletteOf: (s: Season) => Palette) {
  const { width, height, groundY } = SCENE_SIZE[variant]
  const hero = variant === 'hero'

  const plant = (s: Season, x: number, scale: number, seed: number, density: number, leafScale: number): Planted => {
    const palette = paletteOf(s)
    return {
      tree: createTree(seed, Math.round(LEAVES[s].count * density), LEAVES[s].size * leafScale, LEAVES[s].spread),
      season: s,
      x,
      scale,
      sprites: palette.leaves.map(makeLeafSprite),
      back: makeLeafSprite(palette.leafBack),
      nextFall: Math.random(),
    }
  }
  const planted = hero ? [plant(season, TREE_X, 1, 7, 1, 1)] : SEASONS.map((s, i) => plant(s.id, 40 + i * 80, 0.44, 11 + i, 0.4, 1.5))

  const falling: Falling[] = []
  const settled: Falling[] = []
  const flakes: Flake[] = []
  let time = 0
  let wind = 0
  let groundLayer: HTMLCanvasElement | null = null
  let woodLayer: HTMLCanvasElement | null = null

  function makeFalling(p: Planted): Falling {
    const leaf = p.tree.leaves[Math.floor(Math.random() * p.tree.leaves.length)]
    return {
      x: p.x + leaf.x * p.scale,
      y: groundY + leaf.y * p.scale,
      vx: (Math.random() - 0.5) * 8,
      vy: 14 + Math.random() * 14,
      rot: leaf.rot,
      spin: (Math.random() - 0.5) * 3.5,
      phase: Math.random() * Math.PI * 2,
      size: leaf.size * p.scale,
      sprite: p.sprites[leaf.color],
      floor: groundY + (1 + Math.random() * 13) * p.scale,
      scale: p.scale,
    }
  }

  for (const p of planted) {
    for (let i = 0; i < Math.round((SETTLED_AT_START[p.season] ?? 0) * (hero ? 1 : 0.3)); i++) {
      const leaf = makeFalling(p)
      leaf.x = p.x + (Math.random() - 0.5) * 160 * p.scale
      leaf.y = leaf.floor
      leaf.rot = Math.random() * Math.PI * 2
      settled.push(leaf)
    }
    // 첫 화면부터 몇 장은 떨어지는 중으로 보이게
    for (let i = 0; i < (FALL_EVERY[p.season] && hero ? 5 : 0); i++) {
      const leaf = makeFalling(p)
      leaf.y += Math.random() * (leaf.floor - leaf.y)
      falling.push(leaf)
    }
    if (p.season === 'winter') {
      const left = hero ? 0 : p.x - 40
      const right = hero ? width : p.x + 40
      for (let i = 0; i < (hero ? 60 : 16); i++) {
        flakes.push({
          x: left + Math.random() * (right - left),
          y: Math.random() * groundY,
          r: (0.7 + Math.random() * 1.4) * (hero ? 1 : 0.7),
          speed: (9 + Math.random() * 16) * (hero ? 1 : 0.5),
          phase: Math.random() * Math.PI * 2,
          left,
          right,
        })
      }
    }
  }

  // 새가 앉는 자리: 이름표에 가려지지 않는 왼쪽·위쪽 가지
  const perches = hero
    ? planted[0].tree.perches.map((p) => ({ x: TREE_X + p.x, y: groundY + p.y - 2 })).filter((p) => p.y > 36 && p.y < 150 && (p.x < 142 || p.y < 62))
    : []
  const birds: ReturnType<typeof createBird>[] = []
  // 까치는 가을의 주인공. 봄은 나비, 여름은 잠자리, 겨울은 참새
  if (hero && season === 'autumn' && perches.length > 0) {
    const takenBy = (self: number) => (p: { x: number; y: number }) =>
      birds.some((b, i) => {
        const t = i === self ? null : b.target()
        return t !== null && Math.hypot(t.x - p.x, t.y - p.y) < 28
      })
    birds.push(createBird(perches, width, 0.8, takenBy(0)), createBird(perches, width, 5, takenBy(1)))
  }

  // 계절 손님 (첫 화면). 이름표에 가려지지 않게 왼쪽·위쪽에서 논다
  const petals = hero && season === 'spring' ? createPetals(26, width, groundY + 6) : null
  const butterflies = hero && season === 'spring' ? createButterflies([[52, 150], [150, 48]]) : null
  // 잠자리는 짙은 잎에 묻히지 않게 수관 바깥(왼쪽·위·아래)에서 논다
  const dragonflies = hero && season === 'summer' ? createDragonflies([[12, 20, 70, 60], [14, 132, 70, 176], [180, 18, 240, 56]]) : null

  // 겨울 참새: 낮게 옆으로 뻗은 큰 가지에 둘, 반대쪽 가지에 하나
  const sparrowSpots: SparrowSpot[] = []
  if (hero && season === 'winter') {
    const main = planted[0].tree.segments.filter((s) => s.depth === 1)
    for (const [branch, along, facing] of [[0, 0.35, 1], [0, 0.98, 1], [1, 0.8, -1]] as const) {
      const p = pointOn(main[branch], along)
      sparrowSpots.push({ x: TREE_X + p.x, y: groundY + p.y - 2, facing })
    }
  }
  const sparrows = sparrowSpots.length > 0 ? createSparrows(sparrowSpots) : null

  function layer(scale: number, paint: (g: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const g = canvas.getContext('2d')!
    g.setTransform(scale, 0, 0, scale, 0, 0)
    paint(g)
    return canvas
  }

  function inTree(ctx: CanvasRenderingContext2D, p: Planted, paint: () => void) {
    ctx.save()
    ctx.translate(p.x, groundY)
    ctx.scale(p.scale, p.scale)
    paint()
    ctx.restore()
  }

  function swaying(ctx: CanvasRenderingContext2D, leaf: Leaf, sprite: HTMLCanvasElement) {
    const high = Math.min(Math.max(-leaf.y / 175, 0), 1) // 위쪽 잎일수록 많이 흔들린다
    const dx = (wind * 2.4 + Math.sin(time * 2.4 + leaf.phase) * 0.8) * high
    const dy = Math.sin(time * 3 + leaf.phase) * 0.4
    drawLeaf(ctx, sprite, leaf.x + dx, leaf.y + dy, leaf.size, leaf.rot + Math.sin(time * 2.8 + leaf.phase) * 0.16 + wind * 0.08)
  }

  return {
    /** 화면 크기가 정해지면 움직이지 않는 부분(보도·줄기·가지)을 미리 그려 둔다 */
    setScale(scale: number) {
      groundLayer = layer(scale, (g) => {
        if (hero) {
          if (season === 'summer') drawSun(g, 280, 36, 13, paletteOf(season))
          drawGround(g, width, height, groundY, paletteOf(season), season === 'winter', TREE_X)
          if (season === 'summer') drawShade(g, TREE_X, groundY, 88, paletteOf(season))
        } else drawGround(g, width, height, groundY, paletteOf('autumn'), false)
      })
      woodLayer = layer(scale, (g) => {
        for (const p of planted) inTree(g, p, () => drawWood(g, p.tree, paletteOf(p.season), p.season === 'winter'))
        // 봄 나무 둘레의 개나리
        for (const p of planted) {
          if (p.season !== 'spring') continue
          inTree(g, p, () => {
            drawForsythia(g, hero ? -46 : -36, 6, hero ? 30 : 44, 5, paletteOf('spring'))
            drawForsythia(g, 44, 7, hero ? 24 : 36, 9, paletteOf('spring'))
          })
        }
        if (hero) {
          // 줄기에서 이름표까지 잇는 끈. 오른쪽 끝은 이름표 뒤에 가려진다
          g.strokeStyle = paletteOf(season).bark
          g.lineWidth = 1.3
          g.beginPath()
          g.moveTo(TREE_X, STRING_Y)
          g.lineTo(240, STRING_Y)
          g.stroke()
        }
      })
    },

    /** 움직임을 끈 화면: 새를 앉혀 둔다 */
    pose() {
      birds[0]?.sit()
    },

    update(dt: number) {
      time += dt
      // 잔잔한 바람에 가끔 센 바람
      wind = Math.sin(time * 0.6) * 0.6 + Math.sin(time * 1.7 + 1.3) * 0.3 + Math.max(0, Math.sin(time * 0.23)) ** 8 * 1.8

      for (const p of planted) {
        const every = FALL_EVERY[p.season]
        if (!every) continue
        p.nextFall -= dt
        if (p.nextFall <= 0) {
          falling.push(makeFalling(p))
          p.nextFall = every * (hero ? 1 : 3) * (0.5 + Math.random())
        }
      }
      for (let i = falling.length - 1; i >= 0; i--) {
        const f = falling[i]
        f.x += (f.vx + wind * 11 + Math.sin(time * 2.2 + f.phase) * 18) * dt * f.scale
        f.y += f.vy * dt * f.scale * 1.2
        f.rot += f.spin * dt
        if (f.y >= f.floor) {
          f.y = f.floor
          falling.splice(i, 1)
          settled.push(f)
          if (settled.length > SETTLED_MAX) settled.shift()
        }
      }
      for (const s of flakes) {
        s.y += s.speed * dt
        s.x += (wind * 7 + Math.sin(time * 1.3 + s.phase) * 6) * dt
        if (s.y > groundY) {
          s.y = -4
          s.x = s.left + Math.random() * (s.right - s.left)
        }
        if (s.x > s.right) s.x = s.left
        if (s.x < s.left) s.x = s.right
      }
      for (const b of birds) b.update(dt)
      petals?.update(dt, wind)
      butterflies?.update(dt)
      dragonflies?.update(dt)
      sparrows?.update(dt)
    },

    draw(ctx: CanvasRenderingContext2D) {
      ctx.clearRect(0, 0, width, height)
      if (groundLayer) ctx.drawImage(groundLayer, 0, 0, width, height)
      for (const p of planted) {
        inTree(ctx, p, () => {
          for (const leaf of p.tree.leaves) if (!leaf.front) swaying(ctx, leaf, p.back)
        })
      }
      if (woodLayer) ctx.drawImage(woodLayer, 0, 0, width, height)
      for (const p of planted) {
        inTree(ctx, p, () => {
          for (const leaf of p.tree.leaves) if (leaf.front) swaying(ctx, leaf, p.sprites[leaf.color])
        })
      }
      for (const s of settled) {
        ctx.save()
        ctx.translate(s.x, s.y)
        ctx.scale(1, 0.5) // 바닥에 누운 모습
        drawLeaf(ctx, s.sprite, 0, 0, s.size, s.rot)
        ctx.restore()
      }
      for (const f of falling) drawLeaf(ctx, f.sprite, f.x, f.y, f.size, f.rot, Math.cos(time * 3.5 + f.phase))
      if (flakes.length > 0) {
        ctx.fillStyle = paletteOf('winter').flake
        ctx.globalAlpha = 0.65
        for (const s of flakes) {
          ctx.beginPath()
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      }
      for (const b of birds) {
        const pose = b.pose()
        if (pose) drawMagpie(ctx, pose, paletteOf(season))
      }
      sparrows?.draw(ctx, paletteOf(season))
      petals?.draw(ctx, paletteOf(season))
      butterflies?.draw(ctx, paletteOf(season))
      dragonflies?.draw(ctx, paletteOf(season))
    },
  }
}
