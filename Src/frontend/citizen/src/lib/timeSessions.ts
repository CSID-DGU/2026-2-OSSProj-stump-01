// 활동 시간대 (#198). 화면과 분리한 계산·검사 함수다. 최종 판정은 저장할 때 서버(citizen/records.ts)가 한다.
// 활동 기록은 나무마다 하루 1건이라, 하루에 여러 번 나눠 돌봤으면 시간대를 여러 개 적는다.
import type { TimeSession } from './api'

// ---- 기준값 (서버 records.ts 와 같게 맞춘다) ----
export const MAX_SESSIONS = 6 // 한 기록에 적을 수 있는 시간대 수
export const MAX_TOTAL_MINUTES = 600 // 하루 활동 시간 상한 (10시간)
export const FUTURE_TOLERANCE_MIN = 5 // 시간대 끝이 지금보다 이만큼 늦어도 받는다 (휴대폰 시계 차이)
const DEFAULT_SESSION_MIN = 30 // 처음 보여 줄 시간대 길이

/** 'HH:MM' → 자정부터 센 분. 형식이 틀리면 null */
export function toMinuteOfDay(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

/** 자정부터 센 분 → 'HH:MM' */
export function toHhmm(minuteOfDay: number): string {
  return `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`
}

/** 지금 시각(기기 기준)을 자정부터 센 분 */
export function nowMinuteOfDay(now = new Date()): number {
  return now.getHours() * 60 + now.getMinutes()
}

/** 처음 보여 줄 시간대: 지금(5분 단위로 내림)에서 끝나는 30분. 자정 직후면 자정부터 */
export function defaultSession(nowMinute: number): TimeSession {
  const end = Math.max(Math.floor(nowMinute / 5) * 5, 5)
  return { start: toHhmm(Math.max(end - DEFAULT_SESSION_MIN, 0)), end: toHhmm(end) }
}

/** 시간대 길이의 합(분). 형식이 틀리거나 끝이 시작보다 이른 시간대는 뺀다 */
export function totalMinutes(sessions: TimeSession[]): number {
  return sessions.reduce((sum, s) => {
    const start = toMinuteOfDay(s.start)
    const end = toMinuteOfDay(s.end)
    return start !== null && end !== null && end > start ? sum + end - start : sum
  }, 0)
}

/** 저장할 수 없는 이유 (없으면 null). 화면에 그대로 보여 준다 */
export function sessionProblem(sessions: TimeSession[], nowMinute: number): string | null {
  if (sessions.length === 0) return '시간대를 하나 이상 적어 주세요.'
  const ranges = sessions.map((s) => ({ start: toMinuteOfDay(s.start), end: toMinuteOfDay(s.end) }))
  if (ranges.some((r) => r.start === null || r.end === null)) return '시작과 끝 시각을 모두 적어 주세요.'
  if (ranges.some((r) => r.end! <= r.start!)) return '끝 시각이 시작보다 늦어야 해요. 자정을 넘는 활동은 나눠서 적어 주세요.'
  const sorted = [...ranges].sort((a, b) => a.start! - b.start!)
  if (sorted.some((r, i) => i > 0 && r.start! < sorted[i - 1]!.end!)) return '시간대가 서로 겹쳐요.'
  if (sorted.at(-1)!.end! > nowMinute + FUTURE_TOLERANCE_MIN) return '아직 오지 않은 시각은 적을 수 없어요.'
  if (totalMinutes(sessions) > MAX_TOTAL_MINUTES) return `하루 활동 시간은 ${MAX_TOTAL_MINUTES / 60}시간까지 적을 수 있어요.`
  return null
}

/** 이른 시간대부터 정렬 (저장할 때 보낸다) */
export function sortSessions(sessions: TimeSession[]): TimeSession[] {
  return [...sessions].sort((a, b) => (toMinuteOfDay(a.start) ?? 0) - (toMinuteOfDay(b.start) ?? 0))
}

/** "08:00~08:20, 18:00~18:30" */
export function formatSessions(sessions: TimeSession[]): string {
  return sessions.map((s) => `${s.start}~${s.end}`).join(', ')
}
