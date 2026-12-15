#!/bin/bash
# Double-click this file in Finder to start the Cubing Algorithm Manager.
# If you created a virtual environment in a folder called ".venv" (see README), it is used automatically.
cd "$(dirname "$0")"
if [ -x ".venv/bin/python" ]; then
  PY=".venv/bin/python"
elif command -v python3 >/dev/null 2>&1; then
  PY="python3"
else
  echo "Python 3 is not installed. See the README (Step 1) for how to install it."
  read -n 1 -s -r -p "Press any key to close this window."
  exit 1
fi
"$PY" app.py
