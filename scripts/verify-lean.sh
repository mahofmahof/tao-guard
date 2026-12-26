#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
lean -DwarningAsError=true -o "$tmp/TaoGuard.olean" lean/TaoGuard.lean > "$tmp/axioms"
cat "$tmp/axioms"
if [[ $(wc -l < "$tmp/axioms") -ne 8 ]]; then
  echo 'Unexpected theorem audit count' >&2
  exit 1
fi
if grep -Ev "^'TaoGuard\.[a-z_]+' (does not depend on any axioms|depends on axioms: \[(propext|Quot\.sound|Classical\.choice)(, (propext|Quot\.sound|Classical\.choice))*\])$" "$tmp/axioms"; then
  echo 'Unexpected axioms or Lean output' >&2
  exit 1
fi
LEAN_PATH="$tmp" lean -DwarningAsError=true --run lean/Parity.lean > "$tmp/lean"
node scripts/parity.mjs > "$tmp/sdk"
diff -u "$tmp/lean" "$tmp/sdk"
printf 'Lean/SDK bit-for-bit parity: %s vectors\n' "$(wc -l < "$tmp/sdk")"
