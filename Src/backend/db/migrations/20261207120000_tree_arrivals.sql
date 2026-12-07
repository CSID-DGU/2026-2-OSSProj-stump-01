-- migrate:up
-- 도착 확인: 돌보미가 나무 앞(30m 안)에서 "도착 확인"을 누른 날을 남긴다.
-- 같은 날 그 나무의 활동 기록은 나중에 집에서 남겨도 '현장 확인'(records.verification = location)이 된다.
-- 확인에 쓴 내 위치 좌표는 저장하지 않고, 서버가 받은 시각만 남긴다. 사람·나무·날짜마다 첫 확인 1건.
CREATE TABLE tree_arrivals (
    user_id      bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    tree_id      bigint NOT NULL REFERENCES trees (id) ON DELETE CASCADE,
    arrival_date date NOT NULL,                          -- 한국 시간 날짜
    arrived_at   timestamptz NOT NULL DEFAULT now(),     -- 서버가 받은 시각
    PRIMARY KEY (user_id, tree_id, arrival_date)
);

-- migrate:down
DROP TABLE tree_arrivals;
