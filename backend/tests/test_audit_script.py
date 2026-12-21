"""Reproducibility test for scripts/audit_dataset.py."""

import json
import subprocess
import sys
from pathlib import Path


def test_dataset_audit_script_reproducible() -> None:
    """Running scripts/audit_dataset.py produces expected counts."""
    repo_root = Path(__file__).resolve().parents[2]
    script_path = repo_root / "scripts" / "audit_dataset.py"
    result = subprocess.run(
        [sys.executable, str(script_path)],
        capture_output=True,
        text=True,
        check=True,
    )
    report = json.loads(result.stdout)
    assert report["counts"]["restaurants_json"] == 120
    assert report["counts"]["dishes_json"] == 3000
    assert report["counts"]["intents_json"] == 40
    assert report["duplicates"]["restaurant_ids"] == 0
    assert report["duplicates"]["dish_ids"] == 0
    assert report["relationships"]["orphan_dishes"] == 0
    assert report["prompt_injections_detected"] == 3
