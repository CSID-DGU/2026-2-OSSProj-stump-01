// 시민이 직접 적는 개인정보의 공통 규칙(나이, 휴대폰 형식). 주민등록번호는 받지 않는다.

// ── 기준값 ──
export const MIN_AGE = 14; // 만 14세 미만은 법정대리인 동의가 필요해(개인정보보호법 제22조의2) 받지 않는다
const TIME_ZONE = 'Asia/Seoul';

/** 하이픈이 있어도 없어도 받는다 */
export const PHONE_PATTERN = /^01\d-?\d{3,4}-?\d{4}$/;

/** 휴대폰 번호를 010-1234-5678 형식으로 */
export function normalizePhone(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

/** today(YYYY-MM-DD, 한국 날짜) 기준 만 나이 */
export function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export function seoulToday(now = new Date()): string {
  return now.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
}
