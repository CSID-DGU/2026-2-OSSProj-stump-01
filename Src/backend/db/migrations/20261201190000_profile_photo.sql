-- migrate:up

-- 시민이 고른 프로필 사진 주소(/uploads/…). 본인 화면에만 보여 준다. null 이면 기본 그림
ALTER TABLE users ADD COLUMN profile_photo_url text;

-- migrate:down

ALTER TABLE users DROP COLUMN profile_photo_url;
