"""Entry point for `python -m scripts.run_evals`."""

from __future__ import annotations

import json

from scripts.evaluate_agent import run_evaluation


def main() -> None:
    report = run_evaluation()
    print(json.dumps({k: v for k, v in report.items() if k != "results"}, indent=2))


if __name__ == "__main__":
    main()
