# 배포 (서버 1대)

시민 웹, 구청 웹, API, DB 를 리눅스 서버 한 대에 Docker Compose 로 올린다.

```
CITIZEN_SITE  ─┐                      ┌─ api (Node) ─ db (PostgreSQL + PostGIS)
               ├─ web (Caddy, HTTPS) ─┤
DISTRICT_SITE ─┘                      └─ 업로드 사진 볼륨
```

## 준비

- Ubuntu 24.04 서버(메모리 4GB 에서 쓰는 것을 기준으로 한다), 고정 공인 IP
- 열 포트: 22, 80, 443. DB(5432)와 API(4000)는 열지 않는다
- 주소 두 개의 A 레코드가 서버 IP 를 가리킨다(예: DuckDNS)

## 처음 한 번

서버에서 실행한다.

```bash
# Docker 설치. 끝나면 로그아웃(exit)했다가 다시 접속한다
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
```

```bash
git clone https://github.com/CSID-DGU/2026-2-OSSProj-stump-01.git treecare
cd treecare/Src/deploy
cp .env.example .env
nano .env            # 값 채우기. 비밀 값은 openssl rand -hex 32 로 만든다
chmod 600 .env
sh deploy.sh
```

## 가로수·기상 자료 적재

```bash
docker compose run --rm data trees.py --download --load   # 약 28만 그루. 몇 분 걸린다
docker compose run --rm data weather.py --load            # 최근 365일 (KMA_SERVICE_KEY 필요)
```

## 확인

- `https://<CITIZEN_SITE>/api/health` → `{"status":"ok"}`
- `https://<DISTRICT_SITE>/health` → `{"status":"ok"}`
- 로그: `docker compose logs -f web api`

## 구청 담당자 계정

시민 웹에서 가입한 뒤 서버에서 역할을 바꾼다.

```bash
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

```sql
UPDATE users SET role = 'officer', agency = '중구' WHERE email = '담당자 이메일';
```

## 가입 이메일 인증 켜기 (선택)

1. 서비스용 Gmail 계정을 만들고 2단계 인증을 켠 뒤 "앱 비밀번호"를 만든다. 개인 계정은 쓰지 않는다.
2. 서버 `.env`의 `SMTP_USER`(메일 주소), `SMTP_PASSWORD`(앱 비밀번호 16자리, 띄어쓰기 없이)를 채운다.
3. `docker compose up -d`
4. `https://<CITIZEN_SITE>/api/auth/email` → `{"required":true}`

두 값을 지우고 `docker compose up -d`하면 다시 꺼진다. 메일이 가지 않으면 새 가입이 막히므로 평가 직전에는 실제 가입을 한 번 해 본다.

## 재배포·백업·삭제

- 코드가 바뀌면: `sh deploy.sh`
- 백업: `sh backup.sh` (마이그레이션이 있는 배포 전에 먼저 실행한다)
- 끄기: `docker compose down` (데이터는 남는다). `down -v` 는 DB 와 사진까지 지운다

## 알아 둘 것

- 본인인증이 없어 이름·연락처는 본인이 적은 값이다. 메일 계정을 설정하지 않으면 아무 주소로나 가입된다. 평가용 서버에는 실제 개인정보를 받지 말고, 평가가 끝나면 서버를 지운다.
- 가로수 자료는 공공누리 제4유형(출처표시·상업적 이용금지·변경금지)이다. 원본은 저장소에 올리지 않는다.
