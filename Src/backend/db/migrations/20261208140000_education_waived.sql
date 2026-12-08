-- migrate:up
-- 돌보미 교육 이수 조건(#209): 승인된 돌보미는 돌보미 교육을 마쳐야 활동을 기록한다.
-- education_waived 는 "이 신청은 교육 없이 기록한다"는 표시다(교육 면제).
-- 이 조건이 생기기 전에 이미 승인된 신청은 그대로 기록할 수 있어야 해서 면제로 둔다. 앞으로 승인하는 신청은 false 다.
ALTER TABLE caregiver_applications ADD COLUMN education_waived boolean NOT NULL DEFAULT false;
UPDATE caregiver_applications SET education_waived = true WHERE status IN ('approved', 'ended');

-- migrate:down
ALTER TABLE caregiver_applications DROP COLUMN education_waived;
