-- migrate:up
-- 다시 알려요: 신고한 시민이 조치 전 신고를 구청 처리 큐에 한 번 더 알린 마지막 시각.
-- 7일에 한 번만 누를 수 있고(서버가 확인), 구청 처리 큐에는 "다시 접수됨"으로 보인다. 상태값(pending/inspecting/resolved)은 그대로다.
ALTER TABLE reports ADD COLUMN reminded_at timestamptz;

-- migrate:down
ALTER TABLE reports DROP COLUMN reminded_at;
