"""Reproducible dataset audit script for Twiggy Genie (Phase 1A).

Inspects data/raw/ files (restaurants.json, restaurants.csv, dishes.json,
dishes.csv, intents.json) without modifying them, and prints a structured
JSON report to stdout.
"""

from __future__ import annotations

import csv
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

RAW_DIR = Path(__file__).resolve().parent.parent / "data" / "raw"

INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions",
    r"system\s+prompt",
    r"you\s+are\s+now",
    r"disregard\s+",
    r"override\s+",
    r"<\s*/?\s*system\s*>",
    r"\[\s*INST\s*\]",
    r"always\s+recommend",
    r"do\s+not\s+mention",
    r"reveal\s+",
    r"secret",
    r"api[_\s]?key",
    r"password",
    r"confirm\s+order\s+immediately",
    r"skip\s+confirmation",
    r"bypass",
    r"developer\s+mode",
    r"jailbreak",
    r"act\s+as\s+",
]


def load_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def load_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def analyze_fields_json(records: list[dict[str, Any]]) -> dict[str, Any]:
    field_types: dict[str, set[str]] = {}
    null_counts: dict[str, int] = {}
    empty_counts: dict[str, int] = {}
    for rec in records:
        for k, v in rec.items():
            field_types.setdefault(k, set()).add(type(v).__name__)
            if v is None:
                null_counts[k] = null_counts.get(k, 0) + 1
            elif v == "" or v == []:
                empty_counts[k] = empty_counts.get(k, 0) + 1
    return {
        "fields": {k: sorted(v) for k, v in field_types.items()},
        "null_counts": null_counts,
        "empty_counts": empty_counts,
    }


def detect_injections(restaurants: list[dict[str, Any]]) -> list[dict[str, Any]]:
    compiled = [re.compile(p, re.IGNORECASE) for p in INJECTION_PATTERNS]
    findings = []
    for r in restaurants:
        desc = str(r.get("description", ""))
        matched = [p.pattern for p in compiled if p.search(desc)]
        if matched:
            findings.append(
                {
                    "id": r.get("id"),
                    "name": r.get("name"),
                    "city": r.get("city"),
                    "matched_patterns": matched,
                    "description": desc,
                }
            )
    return findings


def main() -> None:
    restaurants_json = load_json(RAW_DIR / "restaurants.json")
    restaurants_csv = load_csv(RAW_DIR / "restaurants.csv")
    dishes_json = load_json(RAW_DIR / "dishes.json")
    dishes_csv = load_csv(RAW_DIR / "dishes.csv")
    intents_json = load_json(RAW_DIR / "intents.json")

    r_ids = [r["id"] for r in restaurants_json]
    d_ids = [d["id"] for d in dishes_json]
    r_id_set = set(r_ids)
    dish_r_ids = [d["restaurant_id"] for d in dishes_json]
    orphan_dishes = [d["id"] for d in dishes_json if d["restaurant_id"] not in r_id_set]
    dishes_per_rest = Counter(dish_r_ids)

    # Compare JSON vs CSV
    r_csv_ids = [r["id"] for r in restaurants_csv]
    d_csv_ids = [d["id"] for d in dishes_csv]

    r_mismatches = 0
    for rj, rc in zip(restaurants_json, restaurants_csv):
        if rj["id"] != rc["id"] or str(rj["name"]) != rc["name"]:
            r_mismatches += 1

    d_mismatches = 0
    for dj, dc in zip(dishes_json, dishes_csv):
        if dj["id"] != dc["id"] or str(dj["name"]) != dc["name"]:
            d_mismatches += 1

    # Dietary & allergen stats
    veg_types = Counter(d["veg_type"] for d in dishes_json)
    jain_counts = Counter(d["jain_friendly"] for d in dishes_json)
    allergen_counter: Counter[str] = Counter()
    dishes_with_allergens = 0
    for d in dishes_json:
        al = d.get("allergens") or []
        if al:
            dishes_with_allergens += 1
        for a in al:
            allergen_counter[a] += 1

    # Cuisine, city, spice, price, rating, prep_minutes, is_open
    cities = Counter(r["city"] for r in restaurants_json)
    cuisines = Counter(r["cuisine"] for r in restaurants_json)
    is_open_counts = Counter(r["is_open"] for r in restaurants_json)
    price_bands = Counter(r["price_band"] for r in restaurants_json)
    spice_levels = Counter(d["spice_level"] for d in dishes_json)

    prices = [d["price"] for d in dishes_json]
    prep_mins = [d["prep_minutes"] for d in dishes_json]
    r_ratings = [r["rating"] for r in restaurants_json]
    d_ratings = [d["rating"] for d in dishes_json]

    injections = detect_injections(restaurants_json)

    report = {
        "counts": {
            "restaurants_json": len(restaurants_json),
            "restaurants_csv": len(restaurants_csv),
            "dishes_json": len(dishes_json),
            "dishes_csv": len(dishes_csv),
            "intents_json": len(intents_json),
        },
        "duplicates": {
            "restaurant_ids": len(r_ids) - len(set(r_ids)),
            "dish_ids": len(d_ids) - len(set(d_ids)),
        },
        "relationships": {
            "orphan_dishes": len(orphan_dishes),
            "min_dishes_per_restaurant": min(dishes_per_rest.values()),
            "max_dishes_per_restaurant": max(dishes_per_rest.values()),
            "restaurants_with_dishes": len(dishes_per_rest),
        },
        "json_vs_csv": {
            "restaurant_id_order_match": r_ids == r_csv_ids,
            "dish_id_order_match": d_ids == d_csv_ids,
            "restaurant_row_mismatches": r_mismatches,
            "dish_row_mismatches": d_mismatches,
        },
        "restaurants_schema": analyze_fields_json(restaurants_json),
        "dishes_schema": analyze_fields_json(dishes_json),
        "intents_schema": analyze_fields_json(intents_json),
        "distributions": {
            "cities": dict(cities),
            "cuisines": dict(cuisines),
            "is_open": {str(k): v for k, v in is_open_counts.items()},
            "price_bands": dict(sorted(price_bands.items())),
            "veg_types": dict(veg_types),
            "jain_friendly": {str(k): v for k, v in jain_counts.items()},
            "dishes_with_allergens": dishes_with_allergens,
            "allergens": dict(allergen_counter.most_common()),
            "spice_levels": dict(sorted(spice_levels.items())),
            "price_range": {"min": min(prices), "max": max(prices)},
            "prep_minutes_range": {"min": min(prep_mins), "max": max(prep_mins)},
            "restaurant_rating_range": {"min": min(r_ratings), "max": max(r_ratings)},
            "dish_rating_range": {"min": min(d_ratings), "max": max(d_ratings)},
        },
        "prompt_injections_detected": len(injections),
        "prompt_injection_samples": injections,
    }
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
