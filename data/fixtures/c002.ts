export interface C002Row {
  LCNS_NO?: string;
  BSSH_NM?: string;
  PRDLST_REPORT_NO: string;
  PRMS_DT?: string;
  PRDLST_NM: string;
  PRDLST_DCNM?: string;
  RAWMTRL_NM: string;
  RAWMTRL_ORDNO?: string;
  CHNG_DT?: string;
}

// 네트워크나 키 없이 증거 결합 흐름을 재현하기 위한 최소 fixture다.
export const C002_FIXTURE: C002Row[] = [
  { PRDLST_REPORT_NO: "fixture-soy-1", PRDLST_NM: "양조간장", RAWMTRL_NM: "탈지대두" },
  { PRDLST_REPORT_NO: "fixture-soy-1", PRDLST_NM: "양조간장", RAWMTRL_NM: "소맥(밀)" },
  { PRDLST_REPORT_NO: "fixture-mayo-1", PRDLST_NM: "마요네즈", RAWMTRL_NM: "난황액(계란)" },
  { PRDLST_REPORT_NO: "fixture-mayo-1", PRDLST_NM: "마요네즈", RAWMTRL_NM: "대두유" },
  { PRDLST_REPORT_NO: "fixture-mix-1", PRDLST_NM: "부침가루", RAWMTRL_NM: "밀가루" },
  { PRDLST_REPORT_NO: "fixture-paste-1", PRDLST_NM: "재래식 된장", RAWMTRL_NM: "대두" },
  { PRDLST_REPORT_NO: "fixture-fishcake-1", PRDLST_NM: "부산어묵", RAWMTRL_NM: "밀가루, 난백분말" },
];
