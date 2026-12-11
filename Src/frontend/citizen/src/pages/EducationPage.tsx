import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import TopBar from '../components/TopBar'
import { api, ApiError, type EducationArea, type EducationCard } from '../lib/api'
import { useAuth } from '../store/authStore'
import './EducationPages.css'

const SWIPE_PX = 50 // 이만큼 옆으로 밀면 다음·이전 카드

// 돌보미 교육 카드 넘겨 보기 (#42, API #10, 콘텐츠 #34)
// 카드 한 장씩 ‹ › 버튼, 키보드 ←→, 손가락으로 밀어 넘긴다. 다 보면 퀴즈로 간다.
// ?card=카드id 로 열면 그 카드부터 (퀴즈에서 틀린 문제의 근거 카드를 다시 볼 때)
export default function EducationPage() {
  const [params] = useSearchParams()
  const auth = useAuth()
  const completed = auth.status === 'signed-in' && auth.user.educationCompleted
  const [data, setData] = useState<{ areas: EducationArea[]; cards: EducationCard[] } | null>(null)
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const [startCard] = useState(() => params.get('card')) // 처음 열 때의 시작 카드
  const startX = useRef<number | null>(null)

  useEffect(() => {
    let alive = true
    api
      .educationCards()
      .then((d) => {
        if (!alive) return
        setData(d)
        const start = d.cards.findIndex((c) => c.id === startCard)
        if (start >= 0) setIndex(start)
      })
      .catch((e) => {
        if (alive) setError(e instanceof ApiError ? e.message : '교육 카드를 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [startCard])

  const cards = data?.cards ?? []
  const card = cards[index]
  const area = data?.areas.find((a) => a.id === card?.area)
  const last = index === cards.length - 1

  function move(delta: number) {
    setIndex((i) => Math.min(Math.max(i + delta, 0), cards.length - 1))
  }

  // 손가락으로 밀기
  function onPointerDown(e: PointerEvent) {
    startX.current = e.clientX
  }
  function onPointerUp(e: PointerEvent) {
    if (startX.current === null) return
    const dx = e.clientX - startX.current
    startX.current = null
    if (dx <= -SWIPE_PX) move(1)
    else if (dx >= SWIPE_PX) move(-1)
  }

  return (
    <div className="app-shell tc-screen">
      <TopBar title="돌보미 교육" kind="back" />
      <div className="page edu">
        {error && (
          <p className="tc-field__error" role="alert">
            {error}
          </p>
        )}
        {!data && !error && <p className="body edu-muted">불러오는 중이에요.</p>}

        {card && (
          <>
            <div className="edu-progress" aria-hidden="true">
              {cards.map((c, i) => (
                <span key={c.id} className={i <= index ? 'edu-progress__dot is-done' : 'edu-progress__dot'} />
              ))}
            </div>

            <article
              className="edu-card"
              tabIndex={0}
              aria-roledescription="교육 카드"
              aria-label={`${index + 1} / ${cards.length}`}
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') move(1)
                if (e.key === 'ArrowLeft') move(-1)
              }}
            >
              <p className="caption edu-area">
                {area?.name} · {index + 1} / {cards.length}
              </p>
              <h1 className="display edu-card__title">{card.title}</h1>
              <p className="edu-card__body">{card.body}</p>
              {card.points.length > 0 && (
                <ul className="edu-card__points body">
                  {card.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </article>

            <div className="edu-nav">
              <button type="button" className="tc-choice" disabled={index === 0} onClick={() => move(-1)}>
                ‹ 이전
              </button>
              <span className="caption edu-muted">옆으로 밀어도 넘어가요</span>
              <button type="button" className="tc-choice" disabled={last} onClick={() => move(1)}>
                다음 ›
              </button>
            </div>

            <div className="page-bottom">
              {completed && <p className="micro edu-muted edu-center">교육을 이미 이수했어요. 언제든 다시 보고 퀴즈를 풀 수 있어요.</p>}
              {last ? (
                <Link className="tc-btn tc-btn--primary" to="/education/quiz">
                  퀴즈 풀기
                </Link>
              ) : (
                <Link className="tc-link tc-link--muted edu-skip" to="/education/quiz">
                  카드를 건너뛰고 퀴즈 풀기
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
