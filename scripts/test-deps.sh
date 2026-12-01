#!/bin/sh
# Installs what the Python tests need into the active environment:
# pytest-homeassistant-custom-component (which brings Home Assistant) and the
# frontend package at the version that Home Assistant pins.
#   python3 -m venv .venv && . .venv/bin/activate && scripts/test-deps.sh
# Extra arguments go to pip (e.g. --uploaded-prior-to 2026-10-25).
set -e
pip install -r requirements_test.txt "$@"
pip install "$@" $(python -c "
import json, pathlib, homeassistant
manifest = pathlib.Path(homeassistant.__file__).parent / 'components/frontend/manifest.json'
print(' '.join(json.loads(manifest.read_text())['requirements']))")
