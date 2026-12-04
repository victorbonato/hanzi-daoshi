#!/bin/bash
# Generates the scenes group's art with the Codex CLI: ./run.sh name ref.png [name ref.png ...] (refs in $A)
A=${A:-/tmp/scn/gen}; P=$(cd "$(dirname "$0")" && pwd)
gen() { codex exec --skip-git-repo-check -C "$A" -s workspace-write -i "$A/$2" -o "$A/last-$1.txt" "$(cat "$P/$1.txt")" > "$A/log-$1.txt" 2>&1; echo "$1 exit $? $(ls "$A/$1.png" 2>/dev/null)"; }
while [ $# -gt 1 ]; do gen "$1" "$2" & shift 2; done; wait; echo ALL DONE
