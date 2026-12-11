import type { ReactNode } from 'react'
import { NavLink } from 'react-router'

// 시민 웹 주 메뉴 5개. 순서와 이름은 디자인 가이드(BottomNav)를 따른다.
// NavLink는 지금 주소와 같은 메뉴에 aria-current="page"를 자동으로 붙인다.
// 휴대폰에서는 아이콘 + 글자를 한 칸(높이 56px)으로 그려 손가락으로 누르기 쉽게 하고,
// 데스크탑(위쪽 메뉴)에서는 아이콘을 숨기고 노란 밑줄로 지금 화면을 표시한다(index.css).

// 아이콘은 글자색을 따라가는 선 그림(stroke). 글자와 함께 있어 화면 읽기에서는 건너뛴다(aria-hidden)
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="tc-nav__icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

const MENUS = [
  { to: '/', label: '홈', end: true, icon: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /> },
  {
    to: '/map',
    label: '지도',
    end: false,
    icon: (
      <>
        <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
  },
  {
    to: '/records',
    label: '기록',
    end: false,
    icon: (
      <>
        <rect x="5" y="3" width="14" height="18" rx="2" />
        <path d="M9 8h6M9 12h6M9 16h4" />
      </>
    ),
  },
  {
    to: '/group',
    label: '우리 단체',
    end: false,
    icon: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
        <circle cx="17" cy="9" r="2.5" />
        <path d="M16 14.2c2.9.4 5 2.8 5 5.8" />
      </>
    ),
  },
  {
    to: '/me',
    label: '나',
    end: false,
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
      </>
    ),
  },
]

export default function BottomNav() {
  return (
    <nav className="tc-nav" aria-label="주 메뉴">
      {MENUS.map((menu) => (
        <NavLink key={menu.to} to={menu.to} end={menu.end}>
          <Icon>{menu.icon}</Icon>
          {menu.label}
        </NavLink>
      ))}
    </nav>
  )
}
