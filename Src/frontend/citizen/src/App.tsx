import { useEffect } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router'
import AppLayout from './components/AppLayout'
import ApplyPage from './pages/ApplyPage'
import IntroGate from './components/IntroGate'
import MyApplicationsPage from './pages/MyApplicationsPage'
import RequireLogin from './components/RequireLogin'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import MapPage from './pages/MapPage'
import MePage from './pages/MePage'
import NotificationsPage from './pages/NotificationsPage'
import ProfilePage from './pages/ProfilePage'
import RecordNewPage from './pages/RecordNewPage'
import RecordsPage from './pages/RecordsPage'
import RentalsPage from './pages/RentalsPage'
import ReportTracePage from './pages/ReportTracePage'
import ReportWritePage from './pages/ReportWritePage'
import SignupPage from './pages/SignupPage'
import StoryEntryPage from './pages/StoryEntryPage'
import StoryWritePage from './pages/StoryWritePage'
import OrganizationPage from './pages/OrganizationPage'
import EducationPage from './pages/EducationPage'
import QuizPage from './pages/QuizPage'
import RewardsPage from './pages/RewardsPage'
import SeasonsPage from './pages/SeasonsPage'
import ReceivedReactionsPage from './pages/ReceivedReactionsPage'
import TreeDetailPage from './pages/TreeDetailPage'
import VolunteerHoursPage from './pages/VolunteerHoursPage'
import { checkSavedLogin } from './store/authStore'

// 주소(URL)와 화면을 연결하는 곳.
// - AppLayout 안에 있는 화면에는 하단 탭이 붙고, 밖에 있는 화면(기록 작성 등)에는 붙지 않는다.
// - RequireLogin 안에 있는 화면은 로그인해야 볼 수 있다. 지도·나무 상세는 QR로 들어온 시민도 보므로 로그인 없이 연다.
export default function App() {
  // 앱을 열 때 저장된 로그인이 아직 유효한지 확인한다
  useEffect(() => {
    checkSavedLogin()
  }, [])

  return (
    <BrowserRouter>
      <Routes>
        {/* 로그인 없이 */}
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignupPage />} />
        <Route path="education" element={<EducationPage />} />
        <Route element={<AppLayout />}>
          <Route path="map" element={<MapPage />} />
          <Route path="trees/:id" element={<TreeDetailPage />} />
          <Route path="stories/:id" element={<StoryEntryPage />} />
        </Route>

        {/* 첫 주소: 로그인 안 했으면 소개 화면, 했으면 홈 */}
        <Route element={<IntroGate />}>
          <Route element={<AppLayout />}>
            <Route index element={<HomePage />} />
          </Route>
        </Route>

        {/* 로그인해야 */}
        <Route element={<RequireLogin />}>
          <Route element={<AppLayout />}>
            <Route path="records" element={<RecordsPage />} />
            <Route path="group" element={<OrganizationPage />} />
            <Route path="me" element={<MePage />} />
          </Route>
          <Route path="records/new" element={<RecordNewPage />} />
          <Route path="reports/new" element={<ReportWritePage />} />
          <Route path="reports/:id" element={<ReportTracePage />} />
          <Route path="volunteer-hours" element={<VolunteerHoursPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="me/profile" element={<ProfilePage />} />
          <Route path="me/reactions" element={<ReceivedReactionsPage />} />
          <Route path="education/quiz" element={<QuizPage />} />
          <Route path="rewards" element={<RewardsPage />} />
          <Route path="seasons" element={<SeasonsPage />} />
          <Route path="apply" element={<ApplyPage />} />
          <Route path="applications" element={<MyApplicationsPage />} />
          <Route path="trees/:id/story/new" element={<StoryWritePage />} />
          <Route path="rentals" element={<RentalsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
