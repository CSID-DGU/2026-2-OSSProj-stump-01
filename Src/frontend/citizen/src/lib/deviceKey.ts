// 이 기기를 구분하는 무작위 값 (#83 QR 호응). 로그인 없이 호응을 남길 때 서버에 보낸다.
// 서버는 이 값으로 "같은 기기는 글 하나에 하루 한 번"을 지키고, 응답·알림에는 내보내지 않는다.
// 사람 정보가 아니라 처음 열 때 만든 무작위 문자열이다.

const KEY = 'treecare.deviceKey'
let memory: string | null = null // 저장이 막힌 브라우저에서 쓰는 값 (탭을 닫으면 새로 만들어진다)

function makeKey(): string {
  // 서버 형식: 영문·숫자·_- 16~64자. randomUUID의 하이픈은 허용된다
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 36).toString(36)).join('')
}

export function getDeviceKey(): string {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return saved
    const key = makeKey()
    localStorage.setItem(KEY, key)
    return key
  } catch {
    memory ??= makeKey()
    return memory
  }
}
