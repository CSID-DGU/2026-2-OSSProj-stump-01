import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import TopBar from '../components/TopBar'
import { api, ApiError, type QuizQuestion, type QuizResult } from '../lib/api'
import { updateSignedInUser, useAuth } from '../store/authStore'
import './EducationPages.css'

// 돌보미 교육 퀴즈 (#42, API #10)
// 서버가 영역별로 무작위 10문항을 준다(정답은 안 준다). 한 문항씩 풀고 마지막에 한꺼번에 낸다.
// 채점·통과 판단(8문항 이상 + 안전 문항 모두 정답)은 서버가 한다. 통과하면 교육 이수가 기록된다.
// 틀린 문항은 풀이와 함께 근거 교육 카드로 가는 링크를 보여 준다. 몇 번이든 다시 풀 수 있다.
export default function QuizPage() {
  const auth = useAuth()
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null)
  const [passScore, setPassScore] = useState(0)
  const [answers, setAnswers] = useState<Record<string, number>>({}) // 문항 id → 고른 보기 위치
  const [index, setIndex] = useState(0)
  const [result, setResult] = useState<QuizResult | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [round, setRound] = useState(0) // 다시 풀기를 누르면 새 문항을 받는다

  useEffect(() => {
    let alive = true
    api
      .quiz()
      .then((q) => {
        if (!alive) return
        setQuestions(q.questions)
        setPassScore(q.passScore)
        setAnswers({})
        setIndex(0)
        setResult(null)
        setError('')
      })
      .catch((e) => {
        if (alive) setError(e instanceof ApiError ? e.message : '퀴즈를 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [round])

  async function submit() {
    if (!questions) return
    setSending(true)
    setError('')
    try {
      const r = await api.submitQuiz(questions.map((q) => ({ questionId: q.id, choice: answers[q.id] })))
      setResult(r)
      // 통과하면 "나" 탭의 교육 이수 표시가 바로 바뀌게 로그인 정보도 고친다
      if (r.educationCompletedAt && auth.status === 'signed-in' && !auth.user.educationCompleted) {
        updateSignedInUser({ ...auth.user, educationCompleted: true, educationRequired: false })
      }
      window.scrollTo(0, 0)
    } catch (e) {
      setError(e instanceof ApiError && e.status === 400 ? '문항이 바뀌었어요. 다시 풀어 주세요.' : '채점하지 못했어요. 잠시 뒤 다시 내 주세요.')
    } finally {
      setSending(false)
    }
  }

  if (result && questions) {
    return (
      <div className="app-shell tc-screen">
        <TopBar title="퀴즈 결과" kind="back" />
        <QuizResultView result={result} questions={questions} onRetry={() => setRound((n) => n + 1)} />
      </div>
    )
  }

  const q = questions?.[index]
  const total = questions?.length ?? 0
  const answeredAll = questions?.every((x) => answers[x.id] !== undefined) ?? false
  const last = index === total - 1

  return (
    <div className="app-shell tc-screen">
      <TopBar title="돌보미 교육 퀴즈" kind="back" />
      <div className="page edu">
        {error && (
          <p className="tc-field__error" role="alert">
            {error}
          </p>
        )}
        {!questions && !error && <p className="body edu-muted">문제를 고르는 중이에요.</p>}

        {q && (
          <>
            <div className="edu-progress" aria-hidden="true">
              {questions!.map((x, i) => (
                <span key={x.id} className={answers[x.id] !== undefined || i === index ? 'edu-progress__dot is-done' : 'edu-progress__dot'} />
              ))}
            </div>
            <p className="caption edu-area">
              {index + 1} / {total} · {passScore}문항 이상, 안전 문항은 모두 맞혀야 통과
            </p>

            <fieldset className="quiz-q">
              <legend className="display quiz-q__title">{q.question}</legend>
              <div className="quiz-choices">
                {q.choices.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    className="quiz-choice"
                    aria-pressed={answers[q.id] === i}
                    onClick={() => setAnswers({ ...answers, [q.id]: i })}
                  >
                    <span className="quiz-choice__mark" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span>{c}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="edu-nav">
              <button type="button" className="tc-choice" disabled={index === 0} onClick={() => setIndex(index - 1)}>
                ‹ 이전
              </button>
              {!last && (
                <button type="button" className="tc-choice" disabled={answers[q.id] === undefined} onClick={() => setIndex(index + 1)}>
                  다음 ›
                </button>
              )}
            </div>

            <div className="page-bottom">
              {last && (
                <button type="button" className="tc-btn tc-btn--primary" disabled={!answeredAll || sending} onClick={submit}>
                  {sending ? '채점하는 중' : answeredAll ? '제출하고 채점받기' : '아직 안 푼 문항이 있어요'}
                </button>
              )}
              <Link className="tc-link tc-link--muted edu-skip" to="/education">
                교육 카드 다시 보기
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function QuizResultView({ result, questions, onRetry }: { result: QuizResult; questions: QuizQuestion[]; onRetry: () => void }) {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const wrong = result.results.filter((r) => !r.correct)

  return (
    <div className="page edu">
      <div className="page-title">
        <p className={result.passed ? 'caption quiz-pass' : 'caption quiz-fail'}>{result.passed ? '통과했어요' : '아쉽게 통과하지 못했어요'}</p>
        <h1 className="display">
          {result.total}문항 중 {result.score}문항 맞혔어요
        </h1>
        <p className="body">
          {result.passed
            ? '돌보미 교육 이수가 기록됐어요. "나" 탭에서 이수 표시를 볼 수 있어요.'
            : !result.safetyAllCorrect
              ? '안전 문항은 모두 맞혀야 해요. 틀린 문항의 카드를 다시 보고 도전해 주세요.'
              : `${result.passScore}문항 이상 맞혀야 통과예요. 틀린 문항의 카드를 다시 보고 도전해 주세요.`}
        </p>
        {!result.passed && result.educationCompletedAt && <p className="caption edu-muted">예전에 이미 이수해서 이수 기록은 그대로예요.</p>}
      </div>

      {wrong.length > 0 && (
        <section className="quiz-review" aria-labelledby="quiz-wrong">
          <h2 id="quiz-wrong" className="tc-section-title">
            틀린 문항 {wrong.length}개
          </h2>
          <ol className="quiz-review__list">
            {wrong.map((r) => {
              const q = byId.get(r.questionId)
              return (
                <li key={r.questionId} className="quiz-review__item">
                  <p className="body quiz-review__q">{q?.question}</p>
                  <p className="caption quiz-fail">고른 답: {q?.choices[r.choice]}</p>
                  <p className="caption quiz-pass">정답: {q?.choices[r.answer]}</p>
                  <p className="caption edu-muted">{r.explanation}</p>
                  <Link className="tc-link caption" to={`/education?card=${r.cardId}`}>
                    이 내용의 교육 카드 보기
                  </Link>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      <div className="page-bottom">
        {result.passed ? (
          <Link className="tc-btn tc-btn--primary" to="/apply">
            돌보미 신청하기
          </Link>
        ) : (
          <button type="button" className="tc-btn tc-btn--primary" onClick={onRetry}>
            새 문제로 다시 풀기
          </button>
        )}
        <Link className="tc-link tc-link--muted edu-skip" to="/me">
          나로 돌아가기
        </Link>
      </div>
    </div>
  )
}
