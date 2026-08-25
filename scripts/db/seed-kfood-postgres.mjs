import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createPool } from "./connection.mjs";

const sourcePath = path.resolve(process.cwd(), "data/generated/kfood-catalog.json");
const sourceBuffer = await fs.readFile(sourcePath);
const sourceDigest = createHash("sha256").update(sourceBuffer).digest("hex");
const catalog = JSON.parse(sourceBuffer.toString("utf8"));
const locales = ["ko", "en", "ja", "zh-CN", "zh-TW"];

function searchable(value) {
  return String(value ?? "").normalize("NFC").toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

async function insertRows(client, table, columns, rows, chunkSize = 250) {
  for (let offset = 0; offset < rows.length; offset += chunkSize) {
    const chunk = rows.slice(offset, offset + chunkSize);
    const values = [];
    const placeholders = chunk.map((row, rowIndex) => {
      const base = rowIndex * columns.length;
      values.push(...row);
      return `(${columns.map((_, columnIndex) => `$${base + columnIndex + 1}`).join(",")})`;
    });
    await client.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${placeholders.join(",")}`, values);
  }
}

const pool = createPool();
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock($1)", [761348211]);
  const current = await client.query("SELECT source_digest FROM catalog_imports WHERE id = $1", ["kfood-catalog"]);
  if (current.rows[0]?.source_digest === sourceDigest) {
    const counts = await client.query(`
      SELECT
        (SELECT count(*)::int FROM official_menus) AS official,
        (SELECT count(*)::int FROM menu_translations) AS translations,
        (SELECT count(*)::int FROM recipes) AS recipes,
        (SELECT count(*)::int FROM recipe_ingredients) AS ingredients
    `);
    const row = counts.rows[0];
    if (row.official === catalog.meta.officialMenuCount
      && row.translations === catalog.meta.officialMenuCount * locales.length
      && row.recipes === catalog.meta.recipeCount
      && row.ingredients === catalog.meta.linkedIngredientRowCount) {
      await client.query("COMMIT");
      process.stdout.write(`catalog already current ${JSON.stringify(row)}\n`);
      process.exitCode = 0;
    } else {
      throw new Error(`catalog digest는 같지만 행 수가 다릅니다: ${JSON.stringify(row)}`);
    }
  } else {
    await client.query("TRUNCATE recipe_ingredients, recipes, menu_translations, official_menus");

    const officialRows = catalog.officialMenus.map((menu) => [
      menu.id,
      menu.category,
      menu.romanization,
      searchable([
        menu.category,
        menu.romanization,
        ...locales.flatMap((locale) => [menu.translations[locale].name, menu.translations[locale].description]),
      ].join(" ")),
    ]);
    await insertRows(client, "official_menus", ["id", "category", "romanization", "search_text"], officialRows);

    const translationRows = catalog.officialMenus.flatMap((menu) => locales.map((locale) => {
      const content = menu.translations[locale];
      return [menu.id, locale, content.name, content.description, searchable(content.name)];
    }));
    await insertRows(client, "menu_translations", ["menu_id", "locale", "name", "description", "search_name"], translationRows);

    const officialById = new Map(catalog.officialMenus.map((menu) => [menu.id, menu]));
    const recipeRows = catalog.recipes.map((recipe) => {
      const official = recipe.officialMenuId ? officialById.get(recipe.officialMenuId) : undefined;
      const searchText = searchable([
        recipe.nameKo,
        recipe.summaryKo,
        recipe.cuisine,
        recipe.dishType,
        ...recipe.ingredients.map((ingredient) => ingredient.nameKo),
        ...(official ? locales.map((locale) => official.translations[locale].name) : []),
      ].join(" "));
      return [
        recipe.id, recipe.nameKo, recipe.summaryKo, recipe.cuisine, recipe.dishType,
        recipe.cookingTimeMinutes ?? null, recipe.caloriesKcal ?? null, recipe.servings ?? null,
        recipe.difficulty, recipe.ingredientCategory ?? null, recipe.estimatedCostKrw ?? null,
        recipe.officialMenuId ?? null, recipe.translationStatus, searchText,
      ];
    });
    await insertRows(client, "recipes", [
      "id", "name_ko", "summary_ko", "cuisine", "dish_type", "cooking_time_minutes", "calories_kcal",
      "servings", "difficulty", "ingredient_category", "estimated_cost_krw", "official_menu_id",
      "translation_status", "search_text",
    ], recipeRows);

    const ingredientRows = catalog.recipes.flatMap((recipe) => recipe.ingredients.map((ingredient) => [
      recipe.id, ingredient.sequence, ingredient.nameKo, ingredient.quantity ?? null,
      ingredient.roleCode ?? null, ingredient.role ?? null,
    ]));
    await insertRows(client, "recipe_ingredients", ["recipe_id", "sequence", "name_ko", "quantity", "role_code", "role"], ingredientRows);

    await client.query(`
      INSERT INTO catalog_imports(id, schema_version, source_digest, generated_at, meta, imported_at)
      VALUES ($1, $2, $3, $4, $5::jsonb, now())
      ON CONFLICT (id) DO UPDATE SET
        schema_version = EXCLUDED.schema_version,
        source_digest = EXCLUDED.source_digest,
        generated_at = EXCLUDED.generated_at,
        meta = EXCLUDED.meta,
        imported_at = now()
    `, ["kfood-catalog", catalog.meta.schemaVersion, sourceDigest, catalog.meta.generatedAt, JSON.stringify(catalog.meta)]);
    await client.query("COMMIT");
    process.stdout.write(`seeded ${catalog.officialMenus.length} menus, ${translationRows.length} translations, ${catalog.recipes.length} recipes, ${ingredientRows.length} ingredients\n`);
  }
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  client.release();
  await pool.end();
}
