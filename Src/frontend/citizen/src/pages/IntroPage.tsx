import { Link, useSearchParams } from 'react-router'
import TreeCanvas from '../components/TreeCanvas'
import { todayKey } from '../lib/date'
import { SEASONS, seasonOf, type Season } from '../lib/seasons'
import './IntroPage.css'

// 로그인하지 않은 사람이 처음 보는 화면. 무슨 서비스인지 바로 알 수 있게 나무 그림, 한 문장, 3단계를 보여 준다.

const SEASON_LINES: Record<Season, string> = {
  spring: '새잎이 나는 봄이에요',
  summer: '잎이 가장 짙은 여름이에요',
  autumn: '은행잎이 물드는 가을이에요',
  winter: '잎을 내려놓은 겨울이에요',
}

// 실제 순서가 있는 흐름이라 번호를 붙인다
const STEPS = [
  { title: '나무를 골라 신청해요', detail: '구청이 확인하고 승인해요' },
  { title: '돌보고 기록해요', detail: '쓰레기 줍기, 잎 살피기, 이상 신고' },
  { title: '봉사시간을 받아요', detail: '월간 보고서를 구청이 승인하면 기록돼요' },
]

export default function IntroPage() {
  const [params] = useSearchParams()
  // 개발 서버에서만 ?season=winter 처럼 다른 계절을 미리 볼 수 있다
  const preview = import.meta.env.DEV ? SEASONS.find((s) => s.id === params.get('season'))?.id : undefined
  const season = preview ?? seasonOf(todayKey())
  const seasonName = SEASONS.find((s) => s.id === season)!.name

  return (
    <div className="app-shell tc-screen">
      <main className="page intro">
        <header className="intro__header">
          <span className="intro__brand">서울 TreeCare</span>
          <Link className="tc-link tc-link--muted intro__login" to="/login">
            로그인
          </Link>
        </header>

        <div>
          <div className="intro__scene">
            <TreeCanvas variant="hero" season={season} label={`${seasonName}의 은행나무 가로수 그림`} />
            {/* QR 명판처럼 나무에 건 이름표. 이름과 관리번호는 중구의 실제 가로수 한 그루다 */}
            <div className="intro__plate">
              <span className="intro__plate-brand">서울 TreeCare</span>
              <strong className="intro__plate-name">
                은행나무,
                <br />
                무교로 41번
              </strong>
              <span className="intro__plate-code">관리번호 11140-01690</span>
              <span className="intro__plate-tag">나무마다 이름이 있어요</span>
            </div>
          </div>
          <p className="caption intro__season">{SEASON_LINES[season]}</p>
        </div>

        <div className="page-title">
          <h1 className="display intro__title">
            우리 동네 가로수 한 그루,
            <br />
            내가 돌봐요
          </h1>
          <p className="body">나무돌보미 자원봉사를 신청하고, 돌본 날을 기록하면 봉사시간으로 이어져요.</p>
        </div>

        <ol className="intro__steps">
          {STEPS.map((step, i) => (
            <li key={step.title} className="intro__step">
              <span className="intro__num" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <p className="label-lg">{step.title}</p>
                <p className="caption intro__muted">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>

        {/* 작은 휴대폰에서도 첫 화면에 바로 보이게 아래에 붙여 둔다 */}
        <div className="intro__cta">
          <Link className="tc-btn tc-btn--primary" to="/map">
            지도에서 돌볼 나무 찾기
          </Link>
        </div>

        <div className="intro__after">
          <Link className="tc-link intro__more" to="/education">
            돌보미 교육 둘러보기
          </Link>
          <p className="micro intro__foot">
            무료 자원봉사이고, 만 14세부터 할 수 있어요.
            <br />
            가로수 정보: 서울 열린데이터광장 「서울시 가로수 위치 정보」
          </p>
        </div>
      </main>
    </div>
  )
}
