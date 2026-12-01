// 메일 보내기. Src/.env 의 SMTP_USER·SMTP_PASSWORD 가 있을 때만 쓴다(Gmail 은 앱 비밀번호).
import nodemailer from 'nodemailer';

// ── 기준값 ──
const DEFAULT_HOST = 'smtp.gmail.com';
const DEFAULT_PORT = 587; // 서버 업체가 25번 포트를 막는 경우가 많다
const TIMEOUT_MS = 10_000;

export type Mail = { to: string; subject: string; text: string };

/** 메일 계정이 설정돼 있는지. 없으면 이메일 인증을 쓰지 않는다 */
export function mailEnabled(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASSWORD);
}

// 테스트에서 실제 발송을 가짜로 바꿀 수 있게 한곳에 둔다
export const mailDeps = {
  send: async ({ to, subject, text }: Mail): Promise<void> => {
    const port = Number(process.env.SMTP_PORT || DEFAULT_PORT);
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || DEFAULT_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    });
    await transport.sendMail({ from: `서울 TreeCare <${process.env.SMTP_USER}>`, to, subject, text });
  },
};
