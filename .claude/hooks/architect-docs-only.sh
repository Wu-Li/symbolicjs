#!/usr/bin/env bash
# Claude Code blocks a tool call on exit 2.
set -eu

file=$(jq -er '.tool_input.file_path | strings | select(length > 0)') || exit 2
root=$(realpath -- "${CLAUDE_PROJECT_DIR:-$PWD}") || exit 2
case "$file" in
  /*) ;;
  *) file="$root/$file" ;;
esac
destination=$(realpath -m -- "$file") || exit 2
case "$destination" in
  "$root/docs/"*) exit 0 ;;
esac
echo "The Architect may only edit documents under docs/." >&2
exit 2
