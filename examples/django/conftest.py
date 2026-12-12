"""Pytest bootstrap for the Django example."""

import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
SDK_SOURCE = REPO_ROOT / "packages" / "ai-citation-sdk" / "src" / "python"

for path in (HERE, SDK_SOURCE):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "aiacta_example.settings")

import django  # noqa: E402

django.setup()
