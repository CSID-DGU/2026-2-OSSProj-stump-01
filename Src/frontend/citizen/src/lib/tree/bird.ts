// 까치 한 마리의 행동: 밖에서 날아와 가지에 앉고, 두리번거리거나 쪼고 폴짝 뛰다가 다시 날아간다.
import type { BirdPose } from './draw'
import type { Point } from './geometry'

const ARRIVE_SECONDS = 2.4
const LEAVE_SECONDS = 1.9
const STAY_SECONDS: [number, number] = [5, 10]
const AWAY_SECONDS: [number, number] = [3, 8]
const ACTION_SECONDS = 0.4

type Action = 'rest' | 'peck' | 'hop' | 'tilt'

const between = ([min, max]: [number, number]) => min + Math.random() * (max - min)

/**
 * perches: 앉을 수 있는 자리. width: 장면 폭(밖에서 들어오고 나간다).
 * delay: 처음 나타나기까지의 시간. taken: 다른 새가 쓰는 자리인지.
 */
export function createBird(perches: Point[], width: number, delay: number, taken: (p: Point) => boolean) {
  let state: 'away' | 'arrive' | 'perched' | 'leave' = 'away'
  let clock = 0
  let wait = delay
  let from: Point = { x: -30, y: 30 }
  let to: Point = perches[0]
  let facing: 1 | -1 = 1
  let action: Action = 'rest'
  let actionClock = 0
  let nextAction = 1

  const outside = (): Point => ({ x: Math.random() < 0.5 ? -30 : width + 30, y: 8 + Math.random() * 50 })

  function pickPerch(): Point {
    const free = perches.filter((p) => !taken(p))
    const list = free.length > 0 ? free : perches
    return list[Math.floor(Math.random() * list.length)]
  }

  function fly(next: 'arrive' | 'leave', start: Point, end: Point) {
    state = next
    clock = 0
    from = start
    to = end
    facing = end.x >= start.x ? 1 : -1
  }

  function perch() {
    state = 'perched'
    clock = 0
    wait = between(STAY_SECONDS)
    action = 'rest'
    actionClock = 0
    nextAction = 0.8
  }

  return {
    /** 지금 앉았거나 앉으러 가는 자리 */
    target: (): Point | null => (state === 'arrive' || state === 'perched' ? to : null),

    /** 움직임을 끈 화면: 처음부터 앉아 있게 한다 */
    sit() {
      to = pickPerch()
      perch()
    },

    update(dt: number) {
      clock += dt
      if (state === 'away' && clock >= wait) fly('arrive', outside(), pickPerch())
      else if (state === 'arrive' && clock >= ARRIVE_SECONDS) perch()
      else if (state === 'perched') {
        actionClock += dt
        if (action !== 'rest' && actionClock >= ACTION_SECONDS) action = 'rest'
        if (actionClock >= nextAction) {
          const roll = Math.random()
          if (roll < 0.25) facing = facing === 1 ? -1 : 1
          else action = roll < 0.5 ? 'peck' : roll < 0.7 ? 'hop' : 'tilt'
          actionClock = 0
          nextAction = 0.7 + Math.random() * 1.3
        }
        if (clock >= wait) fly('leave', to, outside())
      } else if (state === 'leave' && clock >= LEAVE_SECONDS) {
        state = 'away'
        clock = 0
        wait = between(AWAY_SECONDS)
      }
    },

    pose(): BirdPose | null {
      if (state === 'away') return null
      if (state === 'perched') {
        const progress = Math.min(actionClock / ACTION_SECONDS, 1)
        const swing = action === 'rest' ? 0 : Math.sin(progress * Math.PI)
        return {
          x: to.x,
          y: to.y - (action === 'hop' ? swing * 5 : 0),
          facing,
          flying: false,
          wing: 0,
          head: action === 'peck' ? swing * 0.9 : action === 'tilt' ? -swing * 0.45 : 0,
        }
      }
      const p = Math.min(clock / (state === 'arrive' ? ARRIVE_SECONDS : LEAVE_SECONDS), 1)
      // 내려앉을 때는 천천히, 날아오를 때는 점점 빠르게
      const t = state === 'arrive' ? 1 - (1 - p) * (1 - p) : p * p
      const high = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 34 }
      const u = 1 - t
      return {
        x: u * u * from.x + 2 * u * t * high.x + t * t * to.x,
        y: u * u * from.y + 2 * u * t * high.y + t * t * to.y,
        facing,
        flying: true,
        wing: Math.sin(clock * (state === 'arrive' && p > 0.8 ? 30 : 20)),
        head: 0,
      }
    },
  }
}
