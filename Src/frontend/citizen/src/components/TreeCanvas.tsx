import { useEffect, useRef } from 'react'
import { createScene, SCENE_SIZE, type Variant } from '../lib/tree/scene'
import type { Palette } from '../lib/tree/draw'
import { LEAF_COLORS } from '../lib/tree/geometry'
import type { Season } from '../lib/seasons'
import './TreeCanvas.css'

const FRAME_SECONDS = 1 / 31 // 배터리를 아끼려고 초당 30번만 그린다
const MAX_STEP_SECONDS = 0.05 // 탭을 오래 비웠다 돌아와도 한 번에 크게 움직이지 않게

// 그림 색은 TreeCanvas.css의 변수에서 읽는다
function readPalette(element: Element, season: Season): Palette {
  const style = getComputedStyle(element)
  const color = (name: string) => style.getPropertyValue(name).trim()
  return {
    bark: color('--tree-bark'),
    barkDark: color('--tree-bark-dark'),
    barkLight: color('--tree-bark-light'),
    leaves: Array.from({ length: LEAF_COLORS }, (_, i) => color(`--leaf-${season}-${i + 1}`)),
    leafBack: color(`--leaf-${season}-back`),
    snow: color('--tree-snow'),
    flake: color('--tree-flake'),
    ground: color('--tree-ground'),
    curb: color('--tree-curb'),
    birdBlack: color('--bird-black'),
    birdBlue: color('--bird-blue'),
    birdWhite: color('--bird-white'),
    forsythia: color('--forsythia'),
    forsythiaStem: color('--forsythia-stem'),
    petal: color('--petal'),
    butterflyYellow: color('--butterfly-yellow'),
    butterflyBlue: color('--butterfly-blue'),
    butterflyBody: color('--butterfly-body'),
    butterflyEdge: color('--butterfly-edge'),
    sun: color('--summer-sun'),
    shade: color('--summer-shade'),
    dragonfly: color('--dragonfly'),
    dragonflyWing: color('--dragonfly-wing'),
    dragonflyDark: color('--dragonfly-dark'),
    dragonflyVein: color('--dragonfly-vein'),
    sparrowBack: color('--sparrow-back'),
    sparrowCap: color('--sparrow-cap'),
    sparrowBelly: color('--sparrow-belly'),
    sparrowDark: color('--sparrow-dark'),
  }
}

type Props = {
  variant: Variant
  /** hero 의 계절. street 는 네 계절을 모두 보여 준다 */
  season?: Season
  /** 그림 설명. 없으면 꾸밈 그림으로 보고 화면 읽기에서 숨긴다 */
  label?: string
}

// 움직이는 나무 그림. "동작 줄이기"를 켠 사람에게는 멈춘 그림을 보여 주고, 화면 밖에서는 움직이지 않는다.
export default function TreeCanvas({ variant, season = 'autumn', label }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const { width, height } = SCENE_SIZE[variant]
    const scene = createScene(variant, season, (s) => readPalette(canvas, s))
    // 개발 서버에서만 ?motion=on 으로 "동작 줄이기"를 무시하고 움직임을 확인할 수 있다
    const forced = import.meta.env.DEV && new URLSearchParams(window.location.search).get('motion') === 'on'
    const still = !forced && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still) scene.pose()

    const resize = () => {
      if (canvas.clientWidth === 0) return
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round((canvas.clientWidth * height * ratio) / width)
      const scale = canvas.width / width
      scene.setScale(scale)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      scene.draw(ctx)
    }
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)
    resize()

    let onScreen = true
    const viewObserver = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
    })
    viewObserver.observe(canvas)

    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const elapsed = (now - last) / 1000
      if (elapsed < FRAME_SECONDS) return
      last = now
      if (!onScreen) return
      scene.update(Math.min(elapsed, MAX_STEP_SECONDS))
      scene.draw(ctx)
    }
    if (!still) frame = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      viewObserver.disconnect()
    }
  }, [variant, season])

  return (
    <canvas ref={ref} className={`tree-canvas tree-canvas--${variant}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
  )
}
