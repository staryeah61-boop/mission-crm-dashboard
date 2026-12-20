# 분양 CRM 인사이트 리포트 (Mission CRM)

분양 고객·상담·계약·광고 데이터를 Supabase에서 실시간으로 불러와 보여 주는 대시보드입니다.
모든 데이터는 실습용 **100% 합성(가상) 데이터**입니다.

- 대시보드: https://mission-crm-dashboard.vercel.app
- 관리자 페이지: https://mission-crm-dashboard.vercel.app/admin (비밀번호 필요)
- 데이터 정리 로그: https://mission-crm-dashboard.vercel.app/docs/cleaning_log.html

## 구성

- **핵심 지표**: 고객 계약률, 고객 수, 상담 건수, 유효 계약, 완료 계약 금액, 해지율, 평균 계약 금액
- **인사이트 3개**: 발견 → 근거 데이터 → 제안 액션 → 기대 효과·측정 지표
- **디자인**: 그라데이션 배너, 섹션 바로가기 메뉴, 숫자 카운트업·계약률 링·월별 미니 추이, 스크롤 시 카드·차트 등장 애니메이션(동작 줄이기 설정 시 꺼짐)
- **시각화 6개**: 월별 상담·계약 추이(선), 가입 경로별 계약률(막대), 광고 채널별 문의 1건당 광고비 변화(묶음 막대), ‘계약희망’ 미계약 고객의 마지막 상담 후 경과(막대), 고객 등급별 계약률(막대), 영업 담당자별 계약 현황(표)
- **데이터 정리 요약**: 정리 전후 행 수와 처리 건수
- **/admin**: 고객 연락처 검색, 전화번호가 다른 중복 고객, 유효 계약이 여러 건인 세대, 미래 날짜·0원·공유 이메일, 집계에서 제외한 상담

## 데이터 흐름과 보안

1. 원본 `_raw` CSV의 중복·표기 불일치·결측·이상치 정리 → [처리 로그](docs/cleaning_log.md)
2. 정리된 데이터를 Supabase(PostgreSQL) 테이블 7개에 적재 (RLS 켜짐)
3. 공개 페이지는 공개(publishable) 키로 **개인정보가 아닌 칸만** 읽습니다. 고객 이름·전화·이메일과 중복 제거 행은 공개 키로 읽을 수 없게 칸 단위 권한을 막았습니다.
4. `/admin`은 `middleware.js`가 비밀번호(`ADMIN_PASSWORD`)를 확인하고 서명된 쿠키를 발급합니다. 개인정보는 서버 함수 `api/admin-data.js`가 `SUPABASE_SECRET_KEY`로만 읽습니다. 두 값은 Vercel 환경변수에만 있고 코드에는 없습니다.

## 파일

| 파일 | 내용 |
|---|---|
| `index.html`, `style.css`, `app.js` | 공개 대시보드 (외부 라이브러리 없이 SVG로 차트를 그림) |
| `config.js` | Supabase 주소와 공개(publishable) 키 |
| `middleware.js` | `/admin`·관리자 API 비밀번호 잠금 |
| `api/admin-data.js` | 관리자 데이터 API (서버에서 secret 키 사용) |
| `admin/` | 관리자 페이지 |
| `docs/cleaning_log.md`, `docs/cleaning_log.html` | 데이터 정리 로그 (html은 `node tools/build_log.mjs`로 생성) |

## Vercel 환경변수

| 이름 | 값 |
|---|---|
| `ADMIN_PASSWORD` | 관리자 비밀번호 |
| `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys의 secret 키 (`sb_secret_...`) |
