#!/bin/sh
# Repeats the trials in docs/trials.md with three workers (about 10 minutes on four cores).
cd "$(dirname "$0")/.." || exit 1
t="nice node scripts/trials.js"
$t ladder maxdamage random 6 3 && $t ladder heuristic random 6 3 && $t ladder heuristic maxdamage 20 3 &&
$t swap heuristic maxdamage 600 3 && SQUAD=4 $t swap heuristic maxdamage 600 3 &&
$t species heuristic 4000 3 && $t species maxdamage 4000 3 &&
$t ladder search random 1 3 && $t ladder search maxdamage 2 3 && $t ladder search heuristic 4 3 && $t swap search heuristic 75 3
