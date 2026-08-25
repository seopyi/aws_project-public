import assert from "node:assert/strict";
import { after, test } from "node:test";

const databaseConfigured = Boolean(process.env.DATABASE_URL || process.env.PGHOST);
const placeId = "api-test-place";

after(async () => {
  if (!databaseConfigured) return;
  const { closeDatabasePool, queryDatabase } = await import("@/lib/db/pool");
  await queryDatabase("DELETE FROM place_reports WHERE place_id = $1", [placeId]);
  await closeDatabasePool();
});

test("현장 답변 API는 PostgreSQL에서 같은 브라우저의 동일 질문을 갱신한다", { skip: !databaseConfigured }, async () => {
  const route = await import("@/app/api/places/[placeId]/reports/route");
  const { queryDatabase } = await import("@/lib/db/pool");
  await queryDatabase("DELETE FROM place_reports WHERE place_id = $1", [placeId]);
  const context = { params: Promise.resolve({ placeId }) };
  const base = {
    placeName: "API 테스트 식당",
    questionId: "place:shared-equipment",
    questionKo: "조리도구를 함께 사용하나요?",
    questionEn: "Is shared equipment used?",
    responseMode: "yes-no",
    sourceMode: "fixture",
    askedInPerson: true,
    reporterToken: "api-test-reporter-token-1234",
  };

  const created = await route.POST(new Request(`http://localhost/api/places/${placeId}/reports`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...base, answer: "yes" }),
  }), context);
  assert.equal(created.status, 201);

  const updated = await route.POST(new Request(`http://localhost/api/places/${placeId}/reports`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...base, answer: "no", answerNote: "전용 팬은 없다고 들었어요." }),
  }), context);
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).updatedExisting, true);

  const response = await route.GET(new Request(`http://localhost/api/places/${placeId}/reports`), context);
  const result = await response.json() as {
    totalReports: number;
    summaries: { reportCount: number; yesCount: number; noCount: number; recentAnswers: { answerNote?: string }[] }[];
  };
  assert.equal(result.totalReports, 1);
  assert.equal(result.summaries[0].reportCount, 1);
  assert.equal(result.summaries[0].yesCount, 0);
  assert.equal(result.summaries[0].noCount, 1);
  assert.equal(result.summaries[0].recentAnswers[0].answerNote, "전용 팬은 없다고 들었어요.");
});
