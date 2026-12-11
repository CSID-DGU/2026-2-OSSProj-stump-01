import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import TopBar from '../components/TopBar'
import { api, ApiError, type ReceivedReaction } from '../lib/api'
import { formatRelative } from '../lib/date'
import './ReceivedReactionsPage.css'

// 내가 받은 호응 (#83, API #65 GET /me/reactions)
// 내가 쓴 이야기에 지나가는 시민이 남긴 좋아요·한 줄 응답. 남긴 사람은 알 수 없다(로그인 없이 남김).
export default function ReceivedReactionsPage() {
  const [items, setItems] = useState<ReceivedReaction[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    api
      .myReactions()
      .then((r) => {
        if (alive) setItems(r.reactions)
      })
      .catch((e) => {
        if (alive) setError(e instanceof ApiError ? e.message : '받은 호응을 불러오지 못했어요.')
      })
    return () => {
      alive = false
    }
  }, [])

  const likes = items?.filter((r) => r.kind === 'like').length ?? 0
  const replies = items?.filter((r) => r.kind === 'reply').length ?? 0

  return (
    <div className="app-shell tc-screen">
      <TopBar title="받은 호응" kind="back" />
      <div className="page">
        <div className="page-title">
          <h1 className="display">{items && items.length > 0 ? `좋아요 ${likes} · 한 줄 응답 ${replies}` : '받은 호응'}</h1>
          <p className="body">나무 명판 QR을 찍은 사람들이 내 이야기에 남긴 마음이에요. 누가 남겼는지는 알 수 없어요.</p>
        </div>

        {error && (
          <p className="tc-field__error" role="alert">
            {error}
          </p>
        )}
        {items === null && !error && <p className="body reactions-muted">불러오는 중이에요.</p>}
        {items?.length === 0 && <p className="body reactions-muted">아직 받은 호응이 없어요. 나무 이야기를 남기면 지나가는 사람들이 응원을 보낼 수 있어요.</p>}

        {items && items.length > 0 && (
          <ul className="received">
            {items.map((r) => (
              <li key={r.id} className="received__item">
                <span className="caption reactions-muted">
                  {r.tree.name} · {formatRelative(r.createdAt)}
                </span>
                {r.kind === 'reply' ? <p className="received__reply">“{r.body}”</p> : <p className="body">좋아요를 받았어요</p>}
                <Link className="tc-link caption" to={`/stories/${r.entry.id}`}>
                  그 이야기 보기
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
