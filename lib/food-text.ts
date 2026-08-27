/**
 * 음식·재료 문자열을 비교용 키로 정규화한다.
 *
 * 메뉴명 조회, 카탈로그 검색, OCR 원문 대조가 모두 같은 규칙을 써야 한다.
 * 규칙이 갈리면 같은 음식이 경로마다 다른 키로 남아 조회가 조용히 어긋나므로,
 * 이 함수 하나만 두고 각 도메인이 자기 이름으로 감싸 쓴다.
 *
 * 공백과 모든 문장부호·기호를 지우고 NFC로 합성한 뒤 소문자로 맞춘다.
 * 기준 자료(농진청·식약처)의 재료명은 괄호·단위 표기가 달라 별도 규칙을 쓰므로
 * `normalizeReferenceName`은 이 함수와 합치지 않는다.
 */
export function normalizeFoodText(value: string): string {
  return value.normalize("NFC").toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}
