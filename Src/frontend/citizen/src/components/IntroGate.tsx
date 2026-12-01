import { Outlet } from 'react-router'
import IntroPage from '../pages/IntroPage'
import { useAuth } from '../store/authStore'

// 첫 주소(/) 앞에 둔다. 로그인 안 한 사람에게는 로그인 화면 대신 소개 화면을, 로그인한 사람에게는 홈을 보여 준다.
export default function IntroGate() {
  const auth = useAuth()

  // 저장된 로그인을 확인하는 짧은 순간. 소개 화면이 잠깐 비쳤다 사라지지 않게 바탕만 보여 준다.
  if (auth.status === 'checking') {
    return <div className="app-shell tc-screen" aria-busy="true" />
  }

  return auth.status === 'guest' ? <IntroPage /> : <Outlet />
}
