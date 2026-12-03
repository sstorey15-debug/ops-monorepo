#!/usr/bin/env bash
# Build a clean copy of this repo for someone else's project, in one command:
#   bash scripts/build-export.sh [OUT_DIR]
# Copies tracked files only (git ls-files, working-tree contents), drops the maintainer's records, runs a redaction
# scan that fails closed (and deletes OUT_DIR) on anything personal, then starts a fresh git history with a neutral
# author. Private terms for the scan live outside the repo: EXPORT_DENYLIST (default ~/.config/ops-export/denylist.txt).
# Nothing is pushed anywhere.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$(mktemp -d "${TMPDIR:-/tmp}/ops-export.XXXXXX")/ops-export}"
export EXPORT_DENYLIST="${EXPORT_DENYLIST:-$HOME/.config/ops-export/denylist.txt}"

# Path prefixes (repo-relative) that stay with the maintainer.
EXCLUDE=(
  "agent-team-kit/maintainer/"
  "audit/"
  "bellview/"
  "docs/OWNER-CHECKLIST.md"
  "docs/decisions.md"
  "docs/ai-studio/research-"
  "docs/skills-log.md"
  ".github/CODEOWNERS"
  "metadata.json"
)

if [ -e "$OUT" ] && [ -n "$(ls -A "$OUT" 2>/dev/null)" ]; then
  echo "refusing to export into a non-empty $OUT" >&2; exit 2
fi
mkdir -p "$OUT"
fail() { rm -rf "$OUT"; echo "export FAILED: $1 (removed $OUT)" >&2; exit 1; }

excluded() {
  local f="$1" e
  for e in "${EXCLUDE[@]}"; do
    case "$f" in "$e"*) return 0 ;; esac
  done
  return 1
}

n=0
while IFS= read -r -d '' f; do
  excluded "$f" && continue
  [ -f "$REPO/$f" ] || continue   # tracked but deleted in the working tree
  mkdir -p "$OUT/$(dirname "$f")"
  cp -p "$REPO/$f" "$OUT/$f"
  n=$((n + 1))
done < <(git -C "$REPO" ls-files -z)
echo "copied $n tracked files to $OUT"

# Fail closed: a non-zero exit OR a missing "clean" verdict both abort.
scan="$(node "$REPO/tools/redaction-scan.mjs" "$OUT" --denylist "$EXPORT_DENYLIST" 2>&1)" || { echo "$scan" >&2; fail "redaction scan found personal data"; }
echo "$scan"
grep -q "redaction scan clean" <<<"$scan" || fail "redaction scan gave no verdict"

git -C "$OUT" init -q -b main
git -C "$OUT" add -A
git -C "$OUT" -c user.name=Export -c user.email=export@example.com -c commit.gpgsign=false -c core.hooksPath=/dev/null \
  commit -q -m "Initial export" || fail "git commit"
echo "✓ export ready: $OUT"
