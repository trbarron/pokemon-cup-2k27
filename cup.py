#!/usr/bin/env python3
"""Checks and plays Pokemon Cup bots. You need only Python 3.12 or later.

  python3 cup.py check bots/MyBot.py [squad] [--mock-models]
                                                      check a bot, as the cup does
  python3 cup.py squad squads/mine.txt                check a squad
  python3 cup.py play <bot> <squad> <bot> <squad> [pairs] [--mock-models]
                                                      play two bots; each game is played twice, with squads swapped
  python3 cup.py watch <bot> <squad> <bot> <squad> [pairs] [--mock-models]
                                                      play a few games and make watch.html, to see them in a browser

A bot is a .py file or a house bot: random, maxdamage, heuristic or search.
A squad is a text file or a starter squad: Kanto, Johto, Power or Control.

The battle simulator is a JavaScript program. The first run downloads it, and also Node.js if this
computer does not have it, into this folder. Nothing is installed anywhere else.
"""

import os
import pathlib
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
LOCAL = ROOT / ".cup"
NODE_PACKAGE = "nodejs-wheel-binaries==24.19.0"
SCRIPTS = {"check": "check-bot.js", "squad": "check-squad.js", "play": "play.js", "watch": "watch.js"}


def works(node):
    try:
        version = subprocess.run([node, "--version"], capture_output=True, text=True, timeout=30).stdout
        return int(version.strip().lstrip("v").split(".")[0]) >= 22
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return False


def find_node():
    """Returns (node, how to start npm), and downloads Node.js if necessary."""
    node, npm = shutil.which("node"), shutil.which("npm")
    if node and npm and works(node):
        return node, [npm]
    home = LOCAL / "node" / "nodejs_wheel"
    node = home / "bin" / "node"
    if not node.exists():
        print("Downloading Node.js...", file=sys.stderr)
        try:
            subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--disable-pip-version-check", "--no-deps",
                            "--only-binary", ":all:", "--target", str(LOCAL / "node"), NODE_PACKAGE], check=True)
        except subprocess.CalledProcessError:
            sys.exit("Could not download Node.js. Make sure that pip works, or install Node.js 22 or later yourself.")
    return str(node), [str(node), str(home / "lib" / "node_modules" / "npm" / "bin" / "npm-cli.js")]


def main():
    if sys.version_info < (3, 12):
        sys.exit("This needs Python 3.12 or later.")
    if os.name == "nt":
        sys.exit("On Windows, use this inside WSL.")
    if len(sys.argv) < 3 or sys.argv[1] not in SCRIPTS:
        sys.exit(__doc__)
    node, npm = find_node()
    env = {**os.environ, "PATH": os.path.dirname(node) + os.pathsep + os.environ.get("PATH", ""), "CUP_PYTHON": sys.executable}
    lock, done = ROOT / "package-lock.json", ROOT / "node_modules" / ".cup-installed"
    if not (done.exists() and done.read_bytes() == lock.read_bytes()):
        print("Downloading the battle simulator...", file=sys.stderr)
        if subprocess.run([*npm, "ci", "--ignore-scripts", "--silent", "--no-audit", "--no-fund"], cwd=ROOT, env=env).returncode:
            sys.exit("Could not download the battle simulator. Check your connection and try again.")
        done.write_bytes(lock.read_bytes())
    sys.exit(subprocess.run([node, str(ROOT / "scripts" / SCRIPTS[sys.argv[1]]), *sys.argv[2:]], env=env).returncode)


if __name__ == "__main__":
    main()
