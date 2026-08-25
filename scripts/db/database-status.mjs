import { createPool } from "./connection.mjs";

const pool = createPool();
try {
  const result = await pool.query(`
    SELECT
      current_database() AS database,
      current_setting('server_version') AS version,
      (SELECT count(*)::int FROM official_menus) AS official_menus,
      (SELECT count(*)::int FROM menu_translations) AS translations,
      (SELECT count(*)::int FROM recipes) AS recipes,
      (SELECT count(*)::int FROM recipe_ingredients) AS ingredients,
      (SELECT count(*)::int FROM menugen_dishes) AS menugen_dishes,
      (SELECT count(*)::int FROM menugen_ingredients) AS menugen_ingredients,
      (SELECT count(*)::int FROM menugen_dish_translations) AS menugen_dish_translations,
      (SELECT count(*)::int FROM ingredient_translations) AS ingredient_translations,
      (SELECT count(*)::int FROM menugen_dish_translations WHERE quality_status = 'review-needed') AS dish_translations_review_needed,
      (SELECT count(*)::int FROM ingredient_translations WHERE quality_status = 'review-needed') AS ingredient_translations_review_needed,
      (SELECT count(*)::int FROM mfds_c002_materials) AS c002_materials,
      (SELECT count(*)::int FROM ingredient_allergen_evidence) AS ingredient_allergen_evidence,
      (SELECT count(*)::int FROM seoul_tourism_restaurants) AS seoul_tourism_restaurants,
      (SELECT count(*)::int FROM seoul_tourism_menus) AS seoul_tourism_menus,
      (SELECT count(*)::int FROM seoul_tourism_menu_dish_links) AS seoul_tourism_menu_dish_links,
      (SELECT jsonb_build_object(
        'status', status, 'source_version', source_version, 'locale_row_counts', locale_row_counts,
        'restaurant_count', restaurant_count, 'menu_count', menu_count,
        'reference_link_count', reference_link_count, 'completed_at', completed_at, 'error_message', error_message
      ) FROM seoul_tourism_dataset_imports ORDER BY id DESC LIMIT 1) AS seoul_tourism_import,
      (SELECT jsonb_build_object(
        'status', status, 'rows_received', rows_received, 'rows_upserted', rows_upserted,
        'source_total', source_total, 'completed_at', completed_at, 'error_message', error_message
      ) FROM reference_sync_runs WHERE source = 'rda-menugen' ORDER BY id DESC LIMIT 1) AS menugen_sync,
      (SELECT jsonb_build_object(
        'status', status, 'rows_received', rows_received, 'rows_upserted', rows_upserted,
        'source_total', source_total, 'completed_at', completed_at, 'error_message', error_message
      ) FROM reference_sync_runs WHERE source = 'mfds-c002' ORDER BY id DESC LIMIT 1) AS c002_sync,
      (SELECT count(*)::int FROM menus) AS runtime_menus,
      (SELECT count(*)::int FROM menus WHERE provenance->>'source' = 'franchise-disclosure') AS franchise_allergen_menus,
      (SELECT count(*)::int FROM place_reports WHERE expires_at > now()) AS active_place_reports
  `);
  process.stdout.write(`${JSON.stringify(result.rows[0], null, 2)}\n`);
} finally {
  await pool.end();
}
