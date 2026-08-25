import { POPULAR_DISH_KNOWLEDGE } from "@/data/popular-dish-guides";
import { closeDatabasePool } from "@/lib/db/pool";
import { syncDishKnowledgeCatalog } from "@/lib/store";

async function main(): Promise<void> {
  try {
    const count = await syncDishKnowledgeCatalog(POPULAR_DISH_KNOWLEDGE);
    process.stdout.write(`synced ${count} popular dish culture guides\n`);
  } finally {
    await closeDatabasePool();
  }
}

void main();
