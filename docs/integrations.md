# 알레르겐 데이터 연동

## 데이터 역할

| 소스 | 사용하는 값 | 판정에서의 의미 | 단정하면 안 되는 것 |
|---|---|---|---|
| 농진청 메뉴젠 음식·재료 XML | 음식명, `food_List`, 식품명, 중량, 알레르기 정보 | 동명 음식의 표준 재료와 명시 알레르기 정보인 주 근거 | 해당 식당이 같은 레시피·중량을 쓴다는 사실 |
| 식약처 C002 | `PRDLST_NM`, `PRDLST_REPORT_NO`, `RAWMTRL_NM` | 동일·유사 가공제품에 신고된 원재료 보조 사례 | 해당 식당이 그 제품을 사용한다는 사실 |
| 자체 Ingredient DB | 간장→대두/밀, 된장→대두, 마요네즈→난류 등 | 복합 재료의 하위 원재료 그래프 | 특정 제조사 제품의 정확한 배합 |
| 식약처 공식 19종 taxonomy | 1~19 코드, 한·영 명칭, 별칭 | 발생 근거를 사용자용 식품 분류로 정규화 | 개인별 임상 진단 |
| WHO/IUIS nomenclature | 공식 allergen·isoallergen 이름, 생화학명, 분자량, 종, 등록 연구 문구·참고문헌 | 판정된 식품 알레르겐의 국제 표준명과 사용자가 진단서에서 찾을 상세 | 음식에 해당 재료가 들어간다는 근거, 개인 진단 또는 임상 위험도 |

WHO/IUIS는 식품 19종 taxonomy와 목적이 다르다. 예를 들어 난류 판정은 메뉴젠·재료 정보가 만들고, `Gal d 1 (Ovomucoid)` 같은 WHO/IUIS 정보는 그 결과를 설명만 한다. WHO/IUIS 항목은 점수와 `high/possible` 등급에 반영하지 않는다.

업로드한 joint table 1,638행에서 식약처 19종 매핑에 필요한 필드만 축약해 136개 표준 단백질과 187개 아이소알레르겐을 내장했다. 아미노산·염기서열은 선택 UI에 필요하지 않아 포함하지 않았다. `Allergenicity`와 `IsoAllergenicity`는 논문 참여자 집단의 IgE 결합·검사 결과이며 앱 사용자의 상태를 나타내는 개인 데이터가 아니다.

## 공식 출처

- 농촌진흥청 국립식량과학원 메뉴젠 음식·재료 API: <https://www.data.go.kr/data/15143500/openapi.do>
- 기본 API 경로: `https://apis.data.go.kr/1390803/AgriFood/FdFood/getKoreanFoodFdFoodList`
- 식약처 C002 공식 명세: <https://www.foodsafetykorea.go.kr/api/openApiInfo.do?menu_grp=MENU_GRP31&menu_no=661&show_cnt=10&start_idx=1&svc_no=C002>
- 식품안전나라 공식 19종 안내: <https://www.foodsafetykorea.go.kr/portal/board/boardDetail.do?bbs_no=bbs001&menu_grp=MENU_NEW01&menu_no=3120&ntctxt_no=1100304>
- WHO/IUIS 공식 검색: <https://allergen.org/search.php>
- WHO/IUIS 공식 다운로드: <https://allergen.org/downloads.php>

메뉴젠 공공데이터포털 페이지에는 공공누리 제4유형(출처표시, 상업적 이용금지, 변경금지)이 표시되어 있다. 상용 운영 전에는 제공기관에 서비스 이용 범위와 데이터 가공·표시 방식을 확인해야 한다. WHO/IUIS는 다운로드 사용 시 공식 사이트 URL과 최근 공식 간행물 인용을 요청한다.

## 환경변수

```env
RDA_MENUGEN_ENDPOINT=https://apis.data.go.kr/1390803/AgriFood/FdFood/getKoreanFoodFdFoodList
RDA_MENUGEN_API_KEY=
RDA_MENUGEN_PAGE_SIZE=20
RDA_MENUGEN_HEALTH_QUERY=김치찌개
MFDS_API_KEY=
ALLERGEN_DATA_MODE=hybrid
WHO_IUIS_MODE=hybrid
WHO_IUIS_CSV_URL=https://allergen.org/csv.php?table=allergen
```

키는 `.env`의 서버 환경변수로만 주입한다. 메뉴젠 키는 응답이나 브라우저 번들에 포함되지 않으며, URL 전체를 로그에 남기지 않는다. 공공데이터포털의 일반 키와 URL 인코딩 키를 모두 처리한다.

## 모드

- `ALLERGEN_DATA_MODE=fixture`: 외부 호출 없이 메뉴젠·C002 고정 응답으로 엔진과 UI를 테스트한다.
- `ALLERGEN_DATA_MODE=live`: 두 공공 API 호출 실패 시 빈 근거를 반환하고 상태를 실패로 표시한다.
- `ALLERGEN_DATA_MODE=hybrid`(기본): 키가 있으면 실호출하고, 장애 시 fixture로 폴백하면서 화면에 `FIXTURE`를 표시한다.
- `WHO_IUIS_MODE=hybrid`(기본): 공식 base allergen CSV를 6시간 메모리 캐시하고 내장 joint-table 아이소알레르겐 상세와 병합한다.
- `WHO_IUIS_MODE=snapshot`: WHO/IUIS 네트워크 호출 없이 내장된 식약처 19종용 136개 단백질·187개 아이소알레르겐을 쓴다.
- `WHO_IUIS_MODE=live`: 공식 CSV 실패를 상태 오류로 표시하면서 내장 상세를 폴백으로 제공한다.

## 키 입력 후 검증

1. `RDA_MENUGEN_API_KEY`, `MFDS_API_KEY`를 프로젝트 루트 `.env`에 저장하고 Git에 추가하지 않는다.
2. `docker compose up --build -d`로 컨테이너 환경을 갱신한다.
3. `GET http://localhost:3000/api/integrations/health`를 호출한다.
4. `rda-menugen`, `mfds-c002`가 모두 `configured: true`, `reachable: true`, `healthy: true`, `mode: live`인지 확인한다.
5. `POST /api/allergens/analyze`에 아래 요청을 보낸다.

```json
{
  "dishName": "해물파전",
  "ingredients": ["밀가루", "달걀", "오징어", "새우"]
}
```

6. `rda-menugen` 근거가 음식의 실제 XML 재료명·알레르기 정보를 표시하는지 확인한다.
7. C002가 `보조 사례`로 표시되고, 각 finding의 `standardDetails`가 WHO/IUIS 이름을 담되 점수 근거에는 포함되지 않는지 확인한다.

식약처 API는 운영 시간대에 제한 또는 `ERROR-503`을 반환할 수 있다. 이 경우 키 오류로 단정하지 않고 응답 코드와 메시지를 상태 API에 보존한다. 메뉴젠은 HTTP 상태와 XML의 `result_Code`·`result_Msg`를 함께 검사한다.
