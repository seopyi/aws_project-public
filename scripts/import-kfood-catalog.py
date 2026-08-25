#!/usr/bin/env python3
"""정제 레시피 CSV와 한식진흥원 공식 800선 XLSX를 앱용 다국어 카탈로그로 변환한다.

외국어는 공식 표기집의 값을 그대로 보존한다. 레시피명은 공백·문장부호만 정규화한
정확 일치만 자동 연결하며, 유사 문자열 매칭이나 AI 번역은 수행하지 않는다.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import posixpath
import re
import unicodedata
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable
from xml.etree import ElementTree as ET

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
DOC_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"


def clean(value: object) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", str(value or ""))).strip()


def normalized_name(value: str) -> str:
    return re.sub(r"[^0-9A-Za-z가-힣]", "", clean(value)).casefold()


def digits(value: str) -> int | None:
    match = re.search(r"\d+", clean(value).replace(",", ""))
    return int(match.group()) if match else None


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def column_index(cell_reference: str) -> int:
    letters = re.match(r"[A-Z]+", cell_reference)
    if not letters:
        return 0
    index = 0
    for letter in letters.group():
        index = index * 26 + ord(letter) - ord("A") + 1
    return index - 1


def xlsx_cell_value(cell: ET.Element, shared_strings: list[str]) -> str:
    cell_type = cell.attrib.get("t")
    if cell_type == "inlineStr":
        return clean("".join(node.text or "" for node in cell.findall(f".//{{{MAIN_NS}}}t")))
    value = cell.find(f"{{{MAIN_NS}}}v")
    if value is None or value.text is None:
        return ""
    if cell_type == "s":
        return clean(shared_strings[int(value.text)])
    return clean(value.text)


def read_first_xlsx_sheet(path: Path) -> list[list[str]]:
    with zipfile.ZipFile(path) as archive:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in archive.namelist():
            root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            shared_strings = [
                clean("".join(node.text or "" for node in item.findall(f".//{{{MAIN_NS}}}t")))
                for item in root.findall(f"{{{MAIN_NS}}}si")
            ]

        workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        first_sheet = workbook.find(f".//{{{MAIN_NS}}}sheet")
        if first_sheet is None:
            raise ValueError("XLSX에 워크시트가 없습니다.")
        relationship_id = first_sheet.attrib[f"{{{DOC_REL_NS}}}id"]
        relationships = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        target = next(
            relation.attrib["Target"]
            for relation in relationships.findall(f"{{{PKG_REL_NS}}}Relationship")
            if relation.attrib.get("Id") == relationship_id
        )
        sheet_path = target.lstrip("/") if target.startswith("/") else posixpath.normpath(posixpath.join("xl", target))
        sheet = ET.fromstring(archive.read(sheet_path))

        rows: list[list[str]] = []
        for row in sheet.findall(f".//{{{MAIN_NS}}}row"):
            values: list[str] = []
            for cell in row.findall(f"{{{MAIN_NS}}}c"):
                index = column_index(cell.attrib.get("r", "A1"))
                while len(values) <= index:
                    values.append("")
                values[index] = xlsx_cell_value(cell, shared_strings)
            rows.append(values)
        return rows


def padded(row: list[str], size: int = 15) -> list[str]:
    return row + [""] * max(0, size - len(row))


def read_official_menus(path: Path) -> list[dict[str, object]]:
    rows = read_first_xlsx_sheet(path)
    header_index = next(
        (index for index, row in enumerate(rows) if len(row) > 9 and clean(row[1]) == "요리번호" and clean(row[7]) == "영어" and clean(row[9]) == "일본어"),
        None,
    )
    if header_index is None:
        raise ValueError("한식메뉴 외국어표기 800선 헤더를 찾지 못했습니다.")

    menus: list[dict[str, object]] = []
    for raw in rows[header_index + 1 :]:
        row = padded(raw)
        menu_number = clean(row[1])
        name_ko = clean(row[3])
        if not menu_number or not name_ko:
            continue
        translations = {
            "ko": {"name": name_ko, "description": clean(row[6])},
            "en": {"name": clean(row[7]), "description": clean(row[8])},
            "ja": {"name": clean(row[9]), "description": clean(row[10])},
            "zh-CN": {"name": clean(row[11]), "description": clean(row[12])},
            "zh-TW": {"name": clean(row[13]), "description": clean(row[14])},
        }
        if any(not content["name"] or not content["description"] for content in translations.values()):
            raise ValueError(f"공식 번역 누락: {menu_number} {name_ko}")
        menus.append(
            {
                "id": f"kfood-official-{menu_number}",
                "category": clean(row[2]),
                "romanization": clean(row[4]),
                "translations": translations,
            }
        )
    if len(menus) != 800:
        raise ValueError(f"공식 메뉴는 800건이어야 합니다: {len(menus)}건")
    return menus


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as stream:
        return [{key: clean(value) for key, value in row.items()} for row in csv.DictReader(stream)]


def build_catalog(basic_path: Path, ingredient_path: Path, translation_path: Path) -> dict[str, object]:
    official_menus = read_official_menus(translation_path)
    basic_rows = read_csv(basic_path)
    ingredient_rows = read_csv(ingredient_path)
    official_by_name = {
        normalized_name(str(menu["translations"]["ko"]["name"])): menu
        for menu in official_menus
    }

    ingredients_by_recipe: dict[str, list[dict[str, object]]] = defaultdict(list)
    known_recipe_ids = {row["RECIPE_ID"] for row in basic_rows}
    orphan_recipe_ids: set[str] = set()
    linked_ingredient_rows = 0
    for row in ingredient_rows:
        recipe_id = row["RECIPE_ID"]
        if recipe_id not in known_recipe_ids:
            orphan_recipe_ids.add(recipe_id)
            continue
        linked_ingredient_rows += 1
        ingredient: dict[str, object] = {
            "sequence": digits(row["IRDNT_SN"]) or 0,
            "nameKo": row["IRDNT_NM"],
        }
        optional = {
            "quantity": row["IRDNT_CPCTY"],
            "roleCode": row["IRDNT_TY_CODE"],
            "role": row["IRDNT_TY_NM"],
        }
        ingredient.update({key: value for key, value in optional.items() if value})
        ingredients_by_recipe[recipe_id].append(ingredient)

    recipes: list[dict[str, object]] = []
    exact_matched_names: set[str] = set()
    for row in basic_rows:
        recipe_id = row["RECIPE_ID"]
        name_ko = row["RECIPE_NM_KO"]
        name_key = normalized_name(name_ko)
        official = official_by_name.get(name_key)
        recipe: dict[str, object] = {
            "id": f"kfood-recipe-{recipe_id}",
            "nameKo": name_ko,
            "summaryKo": row["SUMRY"],
            "cuisine": row["NATION_NM"],
            "dishType": row["TY_NM"],
            "difficulty": row["LEVEL_NM"],
            "ingredients": sorted(ingredients_by_recipe.get(recipe_id, []), key=lambda item: int(item["sequence"])),
            "translationStatus": "official" if official else "review-needed",
        }
        numeric = {
            "cookingTimeMinutes": digits(row["COOKING_TIME"]),
            "caloriesKcal": digits(row["CALORIE"]),
            "servings": digits(row["QNT"]),
            "estimatedCostKrw": digits(row["PC_NM"]),
        }
        recipe.update({key: value for key, value in numeric.items() if value is not None})
        if row["IRDNT_CODE"]:
            recipe["ingredientCategory"] = row["IRDNT_CODE"]
        if official:
            recipe["officialMenuId"] = official["id"]
            exact_matched_names.add(name_key)
        recipes.append(recipe)

    source_paths = [basic_path, ingredient_path, translation_path]
    generated_at = datetime.fromtimestamp(max(path.stat().st_mtime for path in source_paths), tz=timezone.utc).isoformat().replace("+00:00", "Z")
    return {
        "meta": {
            "schemaVersion": 1,
            "generatedAt": generated_at,
            "officialMenuCount": len(official_menus),
            "recipeCount": len(recipes),
            "recipeUniqueNameCount": len({normalized_name(str(recipe["nameKo"])) for recipe in recipes}),
            "sourceIngredientRowCount": len(ingredient_rows),
            "linkedIngredientRowCount": linked_ingredient_rows,
            "orphanIngredientRowCount": len(ingredient_rows) - linked_ingredient_rows,
            "orphanRecipeIdCount": len(orphan_recipe_ids),
            "exactMatchedRecipeCount": sum(1 for recipe in recipes if recipe["translationStatus"] == "official"),
            "exactMatchedUniqueNameCount": len(exact_matched_names),
            "sources": [{"fileName": path.name, "sha256": sha256(path)} for path in source_paths],
        },
        "officialMenus": official_menus,
        "recipes": recipes,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="K-food 다국어 카탈로그 생성")
    parser.add_argument("basic_csv", type=Path, help="정제 레시피 기본정보 CSV")
    parser.add_argument("ingredient_csv", type=Path, help="정제 레시피 재료정보 CSV")
    parser.add_argument("translations_xlsx", type=Path, help="한식진흥원 외국어표기 800선 XLSX")
    parser.add_argument("--output", type=Path, default=Path("data/generated/kfood-catalog.json"))
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    for source in (args.basic_csv, args.ingredient_csv, args.translations_xlsx):
        if not source.is_file():
            raise FileNotFoundError(source)
    catalog = build_catalog(args.basic_csv, args.ingredient_csv, args.translations_xlsx)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    meta = catalog["meta"]
    print(
        f"K-food catalog: {meta['officialMenuCount']} official menus, "
        f"{meta['recipeCount']} recipes, {meta['linkedIngredientRowCount']} linked ingredients, "
        f"{meta['exactMatchedRecipeCount']} exact recipe matches"
    )


if __name__ == "__main__":
    main()
