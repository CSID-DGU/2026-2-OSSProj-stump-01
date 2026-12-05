import { formatMinutes } from '../content/recordOptions'
import type { TimeSession } from '../lib/api'
import { MAX_SESSIONS, totalMinutes } from '../lib/timeSessions'
import './SessionsField.css'

type SessionsFieldProps = {
  sessions: TimeSession[]
  onChange: (next: TimeSession[]) => void
  onAdd: () => void // 새 시간대를 더한다 (처음 값은 화면이 정한다)
  problem: string | null // 저장할 수 없는 이유 (lib/timeSessions 의 sessionProblem)
}

// 활동 시간대 입력 (#198). 활동 기록은 나무마다 하루 1건이라, 여러 번 나눠 돌봤으면 시간대를 더한다.
// 시각 입력은 브라우저 기본 시계(input type=time)를 써서 휴대폰에서 바퀴·자판으로 고른다.
export default function SessionsField({ sessions, onChange, onAdd, problem }: SessionsFieldProps) {
  const total = totalMinutes(sessions)

  function update(index: number, key: keyof TimeSession, value: string) {
    onChange(sessions.map((s, i) => (i === index ? { ...s, [key]: value } : s)))
  }

  return (
    <fieldset className={problem ? 'tc-field sessions tc-field--error' : 'tc-field sessions'}>
      <legend className="tc-field__label">활동 시간대</legend>
      <ul className="sessions__list">
        {sessions.map((s, i) => (
          <li key={i} className="sessions__row">
            <input
              className="tc-field__input sessions__time"
              type="time"
              step={300}
              value={s.start}
              aria-label={`${i + 1}번째 시간대 시작`}
              onChange={(e) => update(i, 'start', e.target.value)}
            />
            <span className="sessions__dash" aria-hidden="true">
              ~
            </span>
            <input
              className="tc-field__input sessions__time"
              type="time"
              step={300}
              value={s.end}
              aria-label={`${i + 1}번째 시간대 끝`}
              onChange={(e) => update(i, 'end', e.target.value)}
            />
            {sessions.length > 1 && (
              <button
                type="button"
                className="sessions__remove"
                aria-label={`${i + 1}번째 시간대 빼기`}
                onClick={() => onChange(sessions.filter((_, j) => j !== i))}
              >
                빼기
              </button>
            )}
          </li>
        ))}
      </ul>
      {sessions.length < MAX_SESSIONS && (
        <div className="tc-choices__list">
          <button type="button" className="tc-choice" onClick={onAdd}>
            + 시간대 더하기
          </button>
        </div>
      )}
      {problem ? (
        <span className="tc-field__error" role="alert">
          {problem}
        </span>
      ) : (
        <span className="tc-field__help">
          모두 {formatMinutes(total)} · 하루에 여러 번 나눠 돌봤으면 시간대를 더해 주세요. 기록은 나무마다 하루 한 번이에요.
        </span>
      )}
    </fieldset>
  )
}
