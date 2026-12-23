#!/usr/bin/env bash
# Records the README's demonstration: plays web/e2e/demonstration.e2e.ts on a phone, from seed 42, and
# turns its video into docs/demonstration.gif. Needs app_test migrated, as `pnpm e2e` does, and ffmpeg.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUTPUT="$ROOT/web/test-results/demonstration"
GIF="$ROOT/docs/demonstration.gif"

command -v ffmpeg >/dev/null || { echo "ffmpeg is missing: https://ffmpeg.org/download.html" >&2; exit 2; }

rm -rf "$OUTPUT"
(cd "$ROOT/web" && RECORD_DEMONSTRATION=1 pnpm exec playwright test --project demonstration --no-deps)

ffmpeg -v error -y -i "$(find "$OUTPUT" -name video.webm)" \
  -vf "fps=8,split[frames][palette];[palette]palettegen=max_colors=64[colours];[frames][colours]paletteuse=dither=none" \
  "$GIF"
echo "Recorded $GIF"
