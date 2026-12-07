# Family US Trip — v1.0
HTML/CSS/JavaScript 기반 단일 가족 전용 PWA. 개인 서버 불필요.
공개 저장소에는 실제 여행 데이터, 사용자 이메일/UUID, PDF, 비밀번호를 넣지 않는다.

## 1. 먼저 체험
ZIP 압축을 풀고 Python 설치 PC에서 해당 폴더의 터미널로 `python -m http.server 8000` 실행.
브라우저에서 http://localhost:8000 접속 후 가상 데이터 체험. 체험 데이터는 메모리에만 저장되며 새로고침하면 초기화. 실제 서버 공유와 다르다.

## 2. Supabase 설정 (관리자 한 명)
1. https://supabase.com/dashboard 에서 무료 프로젝트 생성. DB 비밀번호는 안전한 비밀번호 관리자에 보관.
2. SQL Editor → New query → supabase/schema.sql 전체 복사 → Run. 새 프로젝트에서 한 번만 실행. 마지막 Realtime publication 오류가 있다면 Database > Publications에서 trip_signal 상태 확인.
3. Authentication 설정에서 공개 가입을 끈다. Authentication > Users에서 관리자 포함 가족 5명의 계정을 직접 생성 또는 초대한다. 이메일 소유 및 확인 상태를 확인한다. 각자 다른 강한 비밀번호를 사용한다. 자녀 계정은 부모가 관리한다. 비밀번호 전달은 공개 채널 금지.
4. Users 화면의 각 UUID를 복사해 members.example.sql의 주석 예시를 SQL Editor에서 실제 값으로 수정하여 실행한다. 예시 파일 자체를 GitHub에 수정 업로드하지 않는다. 부모 두 명 parent, 자녀 세 명 child.
5. Project Connect 또는 API Keys에서 Project URL과 publishable key (또는 legacy anon key)를 확인한다.
6. config.js의 url과 key에 공개용 값만 입력한다. secret/service_role 키나 DB 비밀번호는 절대 입력하지 않는다.

## 3. GitHub Pages 배포
1. https://github.com/new 에서 family-us-trip 이름으로 Public 저장소 생성. 무료 Pages는 공개 저장소 기준이다. 웹사이트와 소스코드 자체는 공개된다.
2. 압축을 풀고 폴더 안의 파일과 supabase 폴더를 Add file > Upload files로 업로드한다. index.html이 저장소 최상위에 있어야 한다. 숨김 파일 .nojekyll도 가능하면 업로드.
3. Settings > Pages > Source: Deploy from a branch > main > /(root) > Save.
4. 배포가 끝나면 Settings > Pages에 표시되는 실제 HTTPS URL을 방문한다. 예: https://YOUR-ID.github.io/family-us-trip/
5. 부모 먼저 로그인하여 더보기 > 여행 기본 정보에서 제목과 출발 날짜를 입력한다. 항공권, 숙소, 일정 등은 확정 정보를 직접 등록. 미확인 값은 빈칸 또는 후보 상태.
6. 가족에게 URL만 공유하고 각자 로그인하게 한다. Android Chrome 메뉴 > 홈 화면에 추가/설치; iPhone Safari 공유 > 홈 화면에 추가. 설치 옵션은 브라우저별 차이가 있다.
7. 업데이트는 GitHub 파일 수정 후 commit. Service Worker 변경 시 sw.js CACHE 버전을 올린다. 앱을 닫았다 열거나 새로고침.

## 4. 사용 방법
홈: D-day, 준비 완료량, 주요 일정. 일정/항공/숙소/렌터카/관광지/공지/여행 영어/일기에 날짜·시간·도시·주소·메모·상태 등록.
부모만 일반 데이터 편집. 자녀는 자신에게 배정된 체크리스트 완료 상태만 변경 가능. 가족 공통 체크리스트는 부모가 변경.
민감한 항목은 부모 전용 체크 후 저장; 공개 일정과 예약번호 포함 상세 자료를 별도 항목으로 분리. 여권번호, 신용카드번호, 여권 사진, 주민등록번호는 입력하지 말 것.
지도: 등록 주소로 Google Maps 열기. 앱 내부 경로 계산 없음.
경비: USD/KRW 별도 합계. 환율 자동 적용/중복 검증 없음.
가족 메뉴: 동기화 및 로그아웃, 선택적 오프라인 사본. 오프라인은 읽기 전용으로 메모와 부모 전용 항목 제외. 기기 로컬에 일부 일정/주소가 남으므로 개인 기기에서만 활성화. 앱을 닫으면 로그인 세션은 메모리에서 사라져 재로그인 필요. 로그아웃하면 오프라인 사본 제거. 분실 기기는 Supabase에서 가족 멤버십 삭제 및 Auth 세션 철회; 이미 내려받은 오프라인 사본은 원격 삭제 불가.
동기화: Realtime WebSocket 변경 이벤트로 재조회하며 5초마다 서버 조회도 수행한다. Realtime 구독 실패 시 주기적 갱신이 대체한다. 변경 충돌은 version 조건으로 거부하고 재조회한다. 오프라인 수정은 지원하지 않는다.
긴급: 911 링크, 보험/영사관/렌터카 연락처 직접 등록. 최신 공식 연락처 확인 후 입력.

## 5. 배포 후 필수 보안 검증 (실제 정보 등록 전)
- 부모 A/B 로그인, 동일 항목 수정 시 약 5초 내 상대 기기에 반영되는지 확인.
- 자녀 계정에서 부모 전용/expense 항목이 API 응답 자체에 없는지 확인.
- 자녀 체크리스트 자기 항목 상태만 PATCH 가능, 제목·private·owner 변경 실패 확인.
- 미인증 및 Auth에만 존재하고 family_members에 없는 사용자에게 trip_items 조회 결과가 비어 있고 수정이 거부되는지 확인.
- 공개 키로 관리자 권한 위조가 불가능한지 확인. GitHub commit history에도 개인정보/비밀키가 없는지 확인.
- 동일 version으로 동시 편집 시 두 번째 요청 거부 확인.
- 오프라인 사본 저장 후 비행기 모드에서 다시 실행, 읽기 전용 확인; 로그아웃 후 사본 제거 확인.
- DB 정책/Realtime/Storage를 테스트하기 전 실제 가족 자료를 넣지 말 것. Realtime에는 여행 원본 테이블 대신 개인정보 없는 trip_signal 수정 알림만 게시하며 실제 데이터는 RLS 적용 REST 조회로 가져온다. 더 엄격한 요구 시 publication에서 trip_signal 제거 후 polling만 사용.
- 부모 MFA 강제, 자체 초대 링크, 계정 회수 UI는 아직 미구현. Supabase 관리자 화면에서 계정 관리. 별도 보안 감사를 거치지 않았다.

## 6. 기능 범위
구현: 로그인 API, RLS SQL, 부모/자녀 권한, CRUD, 변경 로그, 버전 충돌, Realtime 연동 코드 및 5초 fallback, 앱 설치 설정, 오프라인 사본, 지도 링크, 기본 경비 합계, 공지/영어/일기 텍스트.
부분 지원: 항공권/숙소/차량은 공통 필드와 메모 기반; 상세 전문 필드·미국 시간대 자동 변환·알림·앱 안 가족 초대·자동 예약 추출·오프라인 편집·환율·날씨·사진·PDF 첨부 UI·투표·검색·백업/복원·푸시·MFA 등은 후속 개발. Private Storage 정책만 준비됨. 여행 자료는 개인정보 보호를 위해 미탑재.
무료 목표: https://supabase.com/pricing 및 GitHub Pages 정책 확인. 무료 한도/휴면/트래픽에 따라 제한될 수 있다. 유료 전환 없음.
공식 문서: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
https://supabase.com/docs/guides/database/postgres/row-level-security
https://supabase.com/docs/guides/realtime/postgres-changes
