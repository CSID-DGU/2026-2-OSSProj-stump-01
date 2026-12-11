import { existsSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { uploadDir } from '../common/config.js';
import { closePool } from '../common/db.js';
import { resetData } from '../test/fixtures.js';

const api = createApp();
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const jpg = { filename: 'me.jpg', contentType: 'image/jpeg' };
const fileOf = (url: string) => join(uploadDir(), url.split('/').pop()!);

async function signup() {
  const res = await request(api).post('/auth/signup').send({ email: 'p@example.com', password: 'password123', nickname: '사진', over14: true });
  return { Authorization: `Bearer ${res.body.token}` };
}

beforeEach(resetData);
afterAll(closePool);

describe('프로필 사진 /auth/me/photo', () => {
  it('처음에는 없고, 올리면 내 정보에 주소가 담긴다', async () => {
    const auth = await signup();
    expect((await request(api).get('/auth/me').set(auth)).body.photoUrl).toBeNull();

    const res = await request(api).put('/auth/me/photo').set(auth).attach('photos', jpeg, jpg);
    expect(res.status).toBe(200);
    expect(res.body.photoUrl).toMatch(/^\/uploads\/.+\.jpg$/);
    expect(existsSync(fileOf(res.body.photoUrl))).toBe(true);
    expect((await request(api).get('/auth/me').set(auth)).body.photoUrl).toBe(res.body.photoUrl);
    await request(api).delete('/auth/me/photo').set(auth);
  });

  it('바꾸면 옛 파일을 지우고, 삭제하면 null이 되고 파일도 지운다', async () => {
    const auth = await signup();
    const first = (await request(api).put('/auth/me/photo').set(auth).attach('photos', jpeg, jpg)).body.photoUrl;
    const second = (await request(api).put('/auth/me/photo').set(auth).attach('photos', jpeg, jpg)).body.photoUrl;
    expect(second).not.toBe(first);
    expect(existsSync(fileOf(first))).toBe(false);

    const res = await request(api).delete('/auth/me/photo').set(auth);
    expect(res.status).toBe(200);
    expect(res.body.photoUrl).toBeNull();
    expect(existsSync(fileOf(second))).toBe(false);
  });

  it('사진이 없거나 두 장이거나 이미지가 아니면 400', async () => {
    const auth = await signup();
    const none = await request(api).put('/auth/me/photo').set(auth);
    const two = await request(api).put('/auth/me/photo').set(auth).attach('photos', jpeg, jpg).attach('photos', jpeg, jpg);
    const text = await request(api).put('/auth/me/photo').set(auth).attach('photos', Buffer.from('x'), { filename: 'a.txt', contentType: 'text/plain' });
    expect([none.status, two.status, text.status]).toEqual([400, 400, 400]);
  });

  it('로그인하지 않으면 401', async () => {
    expect((await request(api).put('/auth/me/photo')).status).toBe(401);
    expect((await request(api).delete('/auth/me/photo')).status).toBe(401);
  });
});
