-- migrate:up
-- #198 활동 기록 시간대. 활동 기록은 사람·나무·날짜마다 1건만 남기고, 하루에 여러 번 나눠 돌봤으면
-- 시간대(시작~끝)를 여러 개 적는다. records.duration_min 은 시간대 길이의 합으로 서버가 채운다.
-- 이 표가 생기기 전 기록과 활동 시간만 보낸 기록은 시간대가 없다.
CREATE TABLE record_sessions (
    record_id  bigint NOT NULL REFERENCES records (id) ON DELETE CASCADE,
    position   smallint NOT NULL CHECK (position BETWEEN 1 AND 6),  -- 이른 시간대부터 1, 2, ...
    start_time time NOT NULL,                                       -- 한국 시간
    end_time   time NOT NULL,
    PRIMARY KEY (record_id, position),
    CHECK (end_time > start_time)                                   -- 자정을 넘는 시간대는 받지 않는다
);

-- migrate:down
DROP TABLE record_sessions;
