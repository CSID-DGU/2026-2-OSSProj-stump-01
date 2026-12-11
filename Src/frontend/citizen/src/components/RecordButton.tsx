import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../store/authStore'
import './RecordButton.css'

// "오늘 돌봄 기록하기" 버튼 (#211). 승인됐는데 돌보미 교육 전이면 기록 화면으로 보내지 않고
// 안내 창을 띄워 교육으로 이어 준다. 서버도 이 상태의 활동 기록을 막는다(#209).
export default function RecordButton() {
  const auth = useAuth()
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const educationRequired = auth.status === 'signed-in' && auth.user.educationRequired

  useEffect(() => {
    // 안내 창이 열린 채 교육을 마쳐 상태가 바뀌어도 창이 남지 않게 한다
    if (!educationRequired) dialogRef.current?.close()
  }, [educationRequired])

  if (!educationRequired) {
    return (
      <Link className="tc-btn tc-btn--primary" to="/records/new">
        오늘 돌봄 기록하기
      </Link>
    )
  }

  return (
    <>
      <button type="button" className="tc-btn tc-btn--primary" onClick={() => dialogRef.current?.showModal()}>
        오늘 돌봄 기록하기
      </button>
      <dialog ref={dialogRef} className="edu-dialog" aria-labelledby="edu-dialog-title">
        <h2 id="edu-dialog-title" className="edu-dialog__title">
          교육을 받아야 해요
        </h2>
        <p className="body edu-dialog__text">돌보미 승인은 끝났어요. 돌봄 기록은 돌보미 교육을 마친 뒤에 할 수 있어요.</p>
        <div className="edu-dialog__actions">
          <button type="button" className="tc-btn tc-btn--primary" onClick={() => navigate('/education')}>
            교육 받으러 가기
          </button>
          <button type="button" className="tc-btn tc-btn--outline" onClick={() => dialogRef.current?.close()}>
            닫기
          </button>
        </div>
      </dialog>
    </>
  )
}
