#!/usr/bin/env bash
# Publish the plugin to the awesome-dsh-plugin curated list.
#
# The list is the single entry point for both marketplaces: dshmarket reads
# https://awesome-dsh-plugin.com/plugins.json live, and the npm package
# dsh-plugin-catalog (the source of the built-in Discover index) is generated
# from the same data files. One merged PR reaches both channels.
#
# Usage:
#   scripts/publish-to-market.sh [--fork <git-url>] [--branch <name>] [--dry-run]
#
# Without --fork the script stops after building the branch locally and prints
# the exact commands to run once the fork exists.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UPSTREAM="https://github.com/awesome-dsh-plugin/awesome-dsh-plugin.git"
FORK=""
BRANCH="add/dsh-prompt-brain"
WORKDIR="${WORKDIR:-/tmp/awesome-dsh-plugin}"
DRY_RUN=0

while [ $# -gt 0 ]; do
  case "$1" in
    --fork) FORK="$2"; shift 2 ;;
    --branch) BRANCH="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

ENTRY_SRC="$REPO_ROOT/docs/awesome-entry.yml"
ENTRY_NAME="crazy3water__dsh-prompt-brain.yml"

[ -f "$ENTRY_SRC" ] || { echo "missing $ENTRY_SRC" >&2; exit 1; }

if [ -d "$WORKDIR/.git" ]; then
  echo "==> updating checkout at $WORKDIR"
  git -C "$WORKDIR" fetch origin
  git -C "$WORKDIR" checkout -B "$BRANCH" origin/main
else
  echo "==> cloning $UPSTREAM into $WORKDIR"
  git clone --depth 1 --branch main "$UPSTREAM" "$WORKDIR"
  git -C "$WORKDIR" checkout -B "$BRANCH"
fi

echo "==> installing entry as data/plugins/$ENTRY_NAME"
cp "$ENTRY_SRC" "$WORKDIR/data/plugins/$ENTRY_NAME"

echo "==> local entry validation"
if [ -f "$WORKDIR/scripts/validate-entries.mjs" ]; then
  node "$WORKDIR/scripts/validate-entries.mjs" || true
else
  echo "    (no local validator found; CI will check the entry)"
fi

git -C "$WORKDIR" add "data/plugins/$ENTRY_NAME"
git -C "$WORKDIR" -c user.name="${GIT_USER_NAME:-crazy3water}" \
  -c user.email="${GIT_USER_EMAIL:-crazy3water@users.noreply.github.com}" \
  commit -m "Add dsh-prompt-brain" || echo "    (nothing to commit)"

echo
echo "==> branch $BRANCH is ready in $WORKDIR"
git -C "$WORKDIR" --no-pager show --stat --oneline HEAD | head -5

if [ "$DRY_RUN" = "1" ]; then
  echo
  echo "[dry run] stopping before push"
  exit 0
fi

if [ -z "$FORK" ]; then
  cat <<EOF

Next steps (the fork is a one-time manual step in the browser):
  1. Open https://github.com/awesome-dsh-plugin/awesome-dsh-plugin
     and click "Fork" -> fork it as crazy3water/awesome-dsh-plugin.
  2. Re-run this script with your fork URL:
       scripts/publish-to-market.sh --fork git@github.com:crazy3water/awesome-dsh-plugin.git
  3. Open the compare URL printed by the script and send the PR.

EOF
  exit 0
fi

echo "==> pushing to $FORK"
git -C "$WORKDIR" remote set-url fork "$FORK" 2>/dev/null || git -C "$WORKDIR" remote add fork "$FORK"
git -C "$WORKDIR" push --force-with-lease fork "HEAD:refs/heads/$BRANCH"

FORK_OWNER="$(basename "$FORK" .git | sed 's/.*://' )"
echo
echo "==> open the PR:"
echo "    https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/compare/main...$FORK_OWNER:awesome-dsh-plugin:$BRANCH?expand=1"
echo
echo "PR body: $REPO_ROOT/docs/awesome-pr-body.md"
