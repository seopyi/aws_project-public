import { randomUUID } from "node:crypto";
import { queryDatabase, withDatabaseTransaction } from "@/lib/db/pool";
import {
  ensureRuntimeSeed,
  ensureRuntimeSeedWithClient,
  menuFromRow,
  questionFromRow,
  type MenuRow,
  type QuestionRow,
} from "@/lib/db/runtime/shared";
import type { MenuItem, Question } from "@/lib/types";

export async function getQuestionsFromDatabase(storeId: string, status?: Question["status"]): Promise<Question[]> {
  await ensureRuntimeSeed();
  const result = await queryDatabase<QuestionRow>(`
    SELECT * FROM questions
    WHERE store_id = $1 AND ($2::text IS NULL OR status = $2)
    ORDER BY created_at DESC
  `, [storeId, status ?? null]);
  return result.rows.map(questionFromRow);
}

export async function getQuestionFromDatabase(questionId: string): Promise<Question | undefined> {
  const result = await queryDatabase<QuestionRow>("SELECT * FROM questions WHERE id = $1", [questionId]);
  return result.rows[0] ? questionFromRow(result.rows[0]) : undefined;
}

export async function createQuestionInDatabase(menuId: string): Promise<Question> {
  return withDatabaseTransaction(async (client) => {
    await ensureRuntimeSeedWithClient(client);
    const menuResult = await client.query<MenuRow>("SELECT * FROM menus WHERE id = $1", [menuId]);
    const row = menuResult.rows[0];
    if (!row) throw new Error("MENU_NOT_FOUND");
    const menu = menuFromRow(row);
    const id = randomUUID();
    const created = await client.query<QuestionRow>(`
      INSERT INTO questions(id, store_id, menu_id, text_ko, text_en, status)
      VALUES ($1,$2,$3,$4,$5,'pending')
      ON CONFLICT (menu_id) WHERE status = 'pending' DO NOTHING
      RETURNING *
    `, [
      id,
      menu.storeId,
      menuId,
      menu.verificationClaim?.questionKo ?? `${menu.name}에 표시되지 않은 위험 재료나 교차오염 가능성이 없나요?`,
      menu.verificationClaim?.questionEn ?? `Is ${menu.nameEn} free from unlisted risky ingredients and cross-contact?`,
    ]);
    if (created.rows[0]) return questionFromRow(created.rows[0]);
    const existing = await client.query<QuestionRow>(
      "SELECT * FROM questions WHERE menu_id = $1 AND status = 'pending'",
      [menuId],
    );
    return questionFromRow(existing.rows[0]);
  });
}

export async function answerQuestionInDatabase(questionId: string, answer: boolean): Promise<Question> {
  return withDatabaseTransaction(async (client) => {
    const questionResult = await client.query<QuestionRow>("SELECT * FROM questions WHERE id = $1 FOR UPDATE", [questionId]);
    const question = questionResult.rows[0];
    if (!question) throw new Error("QUESTION_NOT_FOUND");
    const menuResult = await client.query<MenuRow>("SELECT * FROM menus WHERE id = $1 FOR UPDATE", [question.menu_id]);
    const menuRow = menuResult.rows[0];
    if (!menuRow) throw new Error("MENU_NOT_FOUND");
    const menu = menuFromRow(menuRow);
    if (answer && menu.verificationClaim) {
      const claim = menu.verificationClaim.ingredientIfYes;
      if (!menu.ingredients.some((ingredient) => ingredient.name === claim.name)) menu.ingredients.push(claim);
    }
    const answeredAt = new Date().toISOString();
    const updatedQuestion = await client.query<QuestionRow>(`
      UPDATE questions SET status = 'answered', answer = $2, answered_at = $3 WHERE id = $1 RETURNING *
    `, [questionId, answer, answeredAt]);
    await client.query(`
      UPDATE menus SET ingredients = $2::jsonb, verified_by = $3, verified_at = $4,
        verification_claim = NULL, updated_at = now()
      WHERE id = $1
    `, [menu.id, JSON.stringify(menu.ingredients), "홍길동 사장님", answeredAt]);
    return questionFromRow(updatedQuestion.rows[0]);
  });
}

export async function verifyMenuInDatabase(menuId: string): Promise<MenuItem> {
  await ensureRuntimeSeed();
  const result = await queryDatabase<MenuRow>(`
    UPDATE menus SET verified_by = $2, verified_at = now(), updated_at = now()
    WHERE id = $1 RETURNING *
  `, [menuId, "홍길동 사장님"]);
  if (!result.rows[0]) throw new Error("MENU_NOT_FOUND");
  return menuFromRow(result.rows[0]);
}
