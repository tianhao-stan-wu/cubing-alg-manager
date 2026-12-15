#!/usr/bin/env python3
"""Start the Cubing Algorithm Manager.

    python3 app.py                 # start and open the browser
    python3 app.py --no-browser    # start without opening the browser
    python3 app.py --data my.json  # use a different database file
    python3 app.py --port 9000     # use a different port
"""

import argparse
import os
import sys

if sys.version_info < (3, 8):
    sys.exit("Python 3.8 or newer is needed. See the README for how to install it.")

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from algmanager.server import run  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description="Cubing Algorithm Manager")
    parser.add_argument("--data", default=os.path.join(HERE, "data", "algorithms.json"),
                        help="path to your algorithm database (JSON file)")
    parser.add_argument("--port", type=int, default=8765, help="port to run on (default 8765)")
    parser.add_argument("--no-browser", action="store_true", help="do not open the browser")
    args = parser.parse_args()
    run(args.data, port=args.port, open_browser=not args.no_browser)


if __name__ == "__main__":
    main()
