# 카카오맵 구현 점검 — 2026-10-17

## 점검 기준

- [카카오맵 이해하기](https://developers.kakao.com/docs/ko/kakaomap/common)
- [카카오맵 REST API](https://developers.kakao.com/docs/ko/kakaomap/rest-api)
- [공통 REST API 오류 코드](https://developers.kakao.com/docs/ko/rest-api/error-code)
- [지도 Web SDK 레퍼런스](https://apis.map.kakao.com/web/documentation/)
- 읽기 전용 비교: `/Users/james/Documents/project/omurice-landing`의 `StoreMapSection.tsx`, 매장 API, `stores.ts`, SDK 타입 선언.

## 공식 문서와 일치하는 구현

| 항목 | 확인 내용 |
| --- | --- |
| 키 분리 | Web SDK는 `NEXT_PUBLIC_KAKAO_MAP_KEY`, 서버 주소 변환은 `KAKAO_REST_API_KEY` 사용. |
| REST 인증 | 주소·키워드 검색에서 `Authorization: KakaoAK …` 사용. REST 키를 클라이언트에 전달하지 않음. |
| SDK 로딩 | `autoload=false` 후 `kakao.maps.load()` 완료 시 생성. 중복 방지·타임아웃·재시도 지원. |
| 좌표 | 응답의 `x`를 경도, `y`를 위도로 처리. 저장 좌표가 있으면 API를 호출하지 않음. |
| 핀 | `CustomOverlay`에 DOM 노드 전달. 외부 매장 문자열을 HTML로 삽입하지 않음. |
| 화면 변경 | 모바일 탭·컨테이너 크기 변경 후 `relayout()` 실행. |
| 제거 | 자체 이벤트 제거 후 `setMap(null)` 및 DOM 정리. |
| 길찾기 | 카카오맵 공식 링크 사용. 새 경로 조회 REST API를 추가로 호출할 필요 없음. |

기존 오므라이스의 SDK·목록·핀·검색·모바일 전환 흐름을 참고하면서, 현재 프로젝트의 타입·디자인·서버 CSV 구조를 유지했습니다. 원본 프로젝트나 키는 수정하지 않았습니다.

## 발견하여 수정한 사항

1. **유사 주소·지역 중심점의 잘못된 핀 방지**
   - 기존 주소 API 처리에서는 첫 결과의 좌표를 바로 사용했습니다.
   - `ROAD_ADDR`/`REGION_ADDR` 결과의 도로명·지번 주소가 입력과 일치하는지 확인합니다. 중첩된 `road_address`/`address`의 일치하는 주소 좌표를 우선 사용합니다.
   - 지역·도로 중심점, 다른 건물 번호, 불일치·모호한 좌표는 제외하고 매장 목록은 유지합니다.
2. **유료 한도 초과의 반복 호출 방지**
   - 공식 오류 `-11`(HTTP 400)을 쿼터 오류로 분류합니다.
   - 기존 `-10`/429 처리와 함께 이후 대기 요청을 중단하고 짧게 캐시합니다.
3. **SDK 실행 중 예외 격리**
   - 핀 생성·제거, 지도 범위/중심/확대, 선택 강조, `relayout()` 예외가 페이지로 전파되지 않게 합니다.
   - 목록과 검색은 유지하고 지도 오류 UI·재시도를 제공합니다. SDK 제거가 실패해도 자체 클릭 이벤트와 핀 DOM을 정리합니다.
4. **커스텀 핀 앵커 범위 준수**
   - 문서상 0~1 범위를 벗어난 `yAnchor: 1.2`를 `1`로 변경했습니다.
   - 기존 핀 위치는 CSS 이동으로 유지합니다.

수정 파일: `src/lib/stores.ts`, `src/components/sections/StoreMapSection.tsx`, `StoreMapSection.module.css`, `tests/stores.test.mjs`, 본 문서와 `data/README.md`.

## 계정 설정 및 현재 상태

공식 안내상 2026-07-21부터 카카오맵 활성화·무료 쿼터 제공 방식이 변경되었습니다. 개발자 계정의 첫 활성화 앱에만 무료 쿼터가 제공되며, 같은 계정의 두 번째 활성화 앱은 비즈월렛·유료 API 설정이 필요합니다. 실제 적용 여부는 뚝손국밥 앱(ID `1607607`)의 무료 쿼터 뱃지와 설정을 확인해야 합니다.

- 확인한 로컬 `.env.local`/`.env`에서 두 카카오 환경변수는 모두 미설정입니다. 값은 출력하거나 변경하지 않았습니다.
- `data/stores.csv`는 헤더만 있습니다. 실제 매장 자료를 임의로 추가하지 않았습니다.
- 앱 관리의 `[카카오맵] > [사용 설정]` 활성화, 해당 JavaScript 키의 SDK 도메인, REST 키 사용 설정, 무료 쿼터 또는 유료 사용 설정을 확인해야 합니다.
- 사용하는 origin을 JavaScript 키에 등록합니다. 예: `http://localhost:3000`, `http://127.0.0.1:3001`, 실제 운영 도메인 `https://www.ttukson.com`. 호스트와 포트가 다르면 각각 확인합니다.
- 이번 점검에서 앱 활성화·과금·쿼터 설정은 변경하지 않았습니다.
- 기존 상태대로 메인페이지 및 내비게이션의 매장찾기 비노출을 유지하고 `/stores`에서 점검합니다.

## 검증 범위

모의 API/SDK 검증은 실제 카카오 연동 확인과 구분합니다.

- `node --test tests/*.test.mjs`: 47개 통과. 매장·SDK 로더와 기존 문의·SEO 회귀 검사 포함.
- `pnpm lint`: 통과.
- `pnpm exec tsc --noEmit`: 통과.
- `pnpm build`: 통과. `/stores`, `/api/stores` 생성 확인.
- 최종 브라우저 청크에 REST 키 환경변수 및 테스트 전용 키 문자열이 없음. API 파일 추적에 `data/stores.csv`가 포함됨을 확인.
- 실제 개발 서버 `http://127.0.0.1:3000/stores`: HTTP 200, 매장 섹션 있음. `/api/stores`: HTTP 200, `{ stores: [], total: 0, withCoordinates: 0 }`.
- 독립 테스트 빌드의 모의 API/SDK 브라우저 검사 12개 흐름 통과: 정상 검색·목록/핀 선택·앵커 범위·모바일 탭/크기 갱신·320~1280px 가로폭 확인, 지도 생성·핀 생성·부분 생성 후 실패·핀 부착·검색 범위·크기 갱신·강조·이동·확대·중심·제거 예외 11종에서 목록 유지, 핀 정리, 재시도 확인. 모든 흐름에서 페이지·콘솔 오류가 없었습니다.
- 브라우저 테스트는 API 응답과 SDK만 모의 처리했고 실제 카카오 요청은 차단했습니다. 검증용 키는 `/tmp`의 테스트 복사본에서만 사용했고 환경 파일에 저장하지 않았습니다. 실제 매장 CSV는 계속 헤더만 유지했습니다.

**미검증:** 신규 앱의 실제 지도 타일·핀, 실주소 변환 및 실환경 길찾기 도착지. 두 키와 계정 설정, 실제 매장 자료가 준비된 후 확인해야 합니다.
