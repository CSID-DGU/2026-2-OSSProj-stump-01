import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import { getDeviceKey } from '../lib/deviceKey'
import './StoryReactions.css'

// 한 줄 응답 글자 수 (서버·용어.md와 같은 기준)
export const REPLY_MAX = 80

type StoryReactionsProps = {
  entryId: number
  likeCount: number
  replyCount: number
}

// 이야기 글 하나에 남기는 호응 (#83, API #65). QR로 들어온 지나가는 시민이 로그인 없이 쓴다.
// - 좋아요 또는 한 줄 응답(80자). 같은 기기는 글 하나에 하루 한 번 (둘을 합쳐서)
// - 한 줄 응답 내용은 글쓴 돌보미만 본다. 이 화면에는 개수만 보인다
export default function StoryReactions({ entryId, likeCount, replyCount }: StoryReactionsProps) {
  const [counts, setCounts] = useState({ like: likeCount, reply: replyCount })
  const [open, setOpen] = useState(false) // 한 줄 응답 입력칸
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState<'like' | 'reply' | null>(null)
  const [message, setMessage] = useState('')

  async function send(kind: 'like' | 'reply') {
    if (sending || done) return
    setSending(true)
    setMessage('')
    try {
      const res = await api.react(entryId, { kind, deviceKey: getDeviceKey(), ...(kind === 'reply' && { body: text.trim() }) })
      setCounts({ like: res.likeCount, reply: res.replyCount })
      setDone(kind)
      setOpen(false)
      setText('')
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setDone(kind)
        setMessage('오늘은 이 이야기에 이미 마음을 남겼어요. 내일 다시 남길 수 있어요.')
      } else if (err instanceof ApiError && err.status === 404) setMessage('이 이야기는 더 이상 공개되어 있지 않아요.')
      else setMessage('남기지 못했어요. 잠시 뒤 다시 해 주세요.')
    } finally {
      setSending(false)
    }
  }

  function submitReply(e: FormEvent) {
    e.preventDefault()
    if (text.trim()) send('reply')
  }

  return (
    <div className="reactions">
      <div className="reactions__bar">
        <button type="button" className="tc-choice reactions__btn" aria-pressed={done === 'like'} disabled={sending || done !== null} onClick={() => send('like')}>
          좋아요 {counts.like > 0 && <span className="reactions__n">{counts.like}</span>}
        </button>
        <button
          type="button"
          className="tc-choice reactions__btn"
          aria-pressed={done === 'reply' || open}
          aria-expanded={open}
          disabled={sending || done !== null}
          onClick={() => setOpen(!open)}
        >
          한 줄 응답 {counts.reply > 0 && <span className="reactions__n">{counts.reply}</span>}
        </button>
      </div>

      {open && (
        <form className="reactions__form" onSubmit={submitReply}>
          <label className="tc-field__label" htmlFor={`reply-${entryId}`}>
            글쓴 돌보미에게 한 줄 남기기 (돌보미만 볼 수 있어요)
          </label>
          <div className="tc-field__row">
            <input
              id={`reply-${entryId}`}
              className="tc-field__input"
              maxLength={REPLY_MAX}
              placeholder="돌봐 주셔서 고마워요"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <button type="submit" className="tc-chip" disabled={!text.trim() || sending}>
              남기기
            </button>
          </div>
          <span className="tc-field__count">
            {text.length}/{REPLY_MAX}
          </span>
        </form>
      )}

      {done && !message && (
        <p className="caption reactions__thanks" role="status">
          {done === 'like' ? '좋아요를 남겼어요.' : '한 줄 응답을 남겼어요.'} 글쓴 돌보미에게 전해져요.
        </p>
      )}
      {message && (
        <p className="caption reactions__message" role="status">
          {message}
        </p>
      )}
    </div>
  )
}
