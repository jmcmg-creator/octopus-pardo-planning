#!/bin/bash
set -euo pipefail

# Only run in remote (Claude Code on the web / cowork) sessions.
# Locally the user has skills installed in ~/.claude/skills/.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

REPO_URL="https://github.com/romainsimon/paperasse.git"
SKILLS=(comptable commissaire-aux-comptes controleur-fiscal fiscaliste notaire syndic)
TARGET_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}/.claude/skills"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

mkdir -p "$TARGET_DIR"

# Skip clone if every skill is already present (idempotent / fast on resume).
all_present=true
for skill in "${SKILLS[@]}"; do
  if [ ! -f "$TARGET_DIR/$skill/SKILL.md" ]; then
    all_present=false
    break
  fi
done

if [ "$all_present" = true ]; then
  echo "Paperasse skills already installed in $TARGET_DIR"
  exit 0
fi

echo "Installing Paperasse skills into $TARGET_DIR"
git clone --depth 1 --quiet "$REPO_URL" "$TMP_DIR/paperasse"

for skill in "${SKILLS[@]}"; do
  if [ -d "$TMP_DIR/paperasse/$skill" ]; then
    rm -rf "$TARGET_DIR/$skill"
    cp -r "$TMP_DIR/paperasse/$skill" "$TARGET_DIR/$skill"
    echo "  installed: $skill"
  else
    echo "  missing in repo: $skill" >&2
  fi
done

echo "Paperasse skills ready."
