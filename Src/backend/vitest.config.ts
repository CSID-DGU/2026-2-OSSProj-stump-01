import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Src/.env의 DB 접속 정보를 읽고, DB 이름만 테스트용으로 바꾼다.
// 테스트는 개발 DB(가로수 적재본)를 건드리지 않고 매번 새로 만든 treecare_test DB에서 돈다.
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const devDb = process.env.POSTGRES_DB;
process.env.POSTGRES_DB = process.env.TEST_POSTGRES_DB ?? 'treecare_test';
if (process.env.POSTGRES_DB === devDb) {
  throw new Error('테스트 DB 이름이 개발 DB와 같다. 테스트가 DB를 지우고 다시 만들므로 다른 이름을 쓴다.');
}
process.env.JWT_SECRET ??= 'test-secret';
// Src/.env에 메일 계정이 있어도 테스트는 메일 인증이 꺼진 상태에서 시작한다(켜는 테스트는 직접 설정)
delete process.env.SMTP_USER;
delete process.env.SMTP_PASSWORD;
// 테스트가 올린 사진은 개발용 uploads 폴더가 아니라 임시 폴더에 쌓는다
process.env.UPLOAD_DIR = join(tmpdir(), 'treecare-test-uploads');

export default defineConfig({
  test: {
    globalSetup: './test/global-setup.ts',
    include: ['**/*.test.ts'],
    exclude: ['node_modules', 'dist', 'data'],
    fileParallelism: false, // 테스트 파일들이 DB 하나를 같이 쓰므로 하나씩 돌린다
  },
});
