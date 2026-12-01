-- migrate:up

-- 가입 전 이메일 인증번호. 번호는 해시로만 둔다. 주소 하나에 한 줄이다.
CREATE TABLE email_verifications (
    email      text        PRIMARY KEY,           -- 소문자로 저장
    code_hash  text        NOT NULL,
    expires_at timestamptz NOT NULL,
    attempts   integer     NOT NULL DEFAULT 0,    -- 번호를 입력해 본 횟수
    sent_at    timestamptz NOT NULL DEFAULT now() -- 마지막 발송 시각(재발송 간격·시간당 상한)
);

-- migrate:down

DROP TABLE email_verifications;
