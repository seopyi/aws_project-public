import { promises as fs } from "node:fs";
import path from "node:path";
import { createSeedState } from "@/data/seed";
import type { MenuItem, Question, RuntimeState } from "@/lib/types";

const dataFile = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_FILE ?? "./runtime/state.json");
let writeQueue = Promise.resolve();

async function readState(): Promise<RuntimeState> {
  try {
    return JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ dataFile, "utf8")) as RuntimeState;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw error;
    return createSeedState();
  }
}

async function persist(state: RuntimeState): Promise<void> {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    const temp = `${dataFile}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(state, null, 2), "utf8");
    await fs.rename(temp, dataFile);
  });
  return writeQueue;
}

export async function getMenus(storeId: string): Promise<MenuItem[]> {
  return (await readState()).menus.filter((menu) => menu.storeId === storeId);
}

export async function getMenu(menuId: string): Promise<MenuItem | undefined> {
  return (await readState()).menus.find((menu) => menu.id === menuId);
}

export async function saveScannedMenus(menus: MenuItem[]): Promise<void> {
  const state = await readState();
  state.menus = [...state.menus.filter((menu) => !menu.id.startsWith("scan-")), ...menus];
  await persist(state);
}

export async function getQuestions(storeId: string, status?: Question["status"]): Promise<Question[]> {
  return (await readState()).questions
    .filter((question) => question.storeId === storeId && (!status || question.status === status))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getQuestion(questionId: string): Promise<Question | undefined> {
  return (await readState()).questions.find((question) => question.id === questionId);
}

export async function createQuestion(menuId: string): Promise<Question> {
  const state = await readState();
  const menu = state.menus.find((item) => item.id === menuId);
  if (!menu) throw new Error("MENU_NOT_FOUND");

  const existing = state.questions.find((item) => item.menuId === menuId && item.status === "pending");
  if (existing) return existing;

  const question: Question = {
    id: crypto.randomUUID(),
    storeId: menu.storeId,
    menuId,
    textKo: menu.verificationClaim?.questionKo ?? `${menu.name}에 표시되지 않은 위험 재료나 교차오염 가능성이 없나요?`,
    textEn: menu.verificationClaim?.questionEn ?? `Is ${menu.nameEn} free from unlisted risky ingredients and cross-contact?`,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  state.questions.push(question);
  await persist(state);
  return question;
}

export async function answerQuestion(questionId: string, answer: boolean): Promise<Question> {
  const state = await readState();
  const question = state.questions.find((item) => item.id === questionId);
  if (!question) throw new Error("QUESTION_NOT_FOUND");
  const menu = state.menus.find((item) => item.id === question.menuId);
  if (!menu) throw new Error("MENU_NOT_FOUND");

  question.status = "answered";
  question.answer = answer;
  question.answeredAt = new Date().toISOString();
  if (answer && menu.verificationClaim) {
    const claim = menu.verificationClaim.ingredientIfYes;
    if (!menu.ingredients.some((item) => item.name === claim.name)) menu.ingredients.push(claim);
  }
  menu.verifiedBy = "홍길동 사장님";
  menu.verifiedAt = question.answeredAt;
  menu.verificationClaim = undefined;
  await persist(state);
  return question;
}

export async function verifyMenu(menuId: string): Promise<MenuItem> {
  const state = await readState();
  const menu = state.menus.find((item) => item.id === menuId);
  if (!menu) throw new Error("MENU_NOT_FOUND");
  menu.verifiedBy = "홍길동 사장님";
  menu.verifiedAt = new Date().toISOString();
  await persist(state);
  return menu;
}

export async function resetDemo(): Promise<RuntimeState> {
  const state = createSeedState();
  await persist(state);
  return state;
}
