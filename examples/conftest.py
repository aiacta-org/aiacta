"""Make the in-repo Python SDK importable when running the example tests."""

import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
SDK_SOURCE = REPO_ROOT / "packages" / "ai-citation-sdk" / "src" / "python"

if str(SDK_SOURCE) not in sys.path:
    sys.path.insert(0, str(SDK_SOURCE))
