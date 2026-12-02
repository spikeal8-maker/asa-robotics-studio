#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 022
image='asa-robotics-studio:24.0.0-a78241b344da'
base='nginx@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3'
if docker image inspect "$image" >/dev/null 2>&1; then
  echo "Image tag already exists; refusing to overwrite the pinned release." >&2
  exit 1
fi
mkdir -p site
tmp=$(mktemp site/.index.html.XXXXXX)
trap 'rm -f -- "$tmp"' EXIT
curl --fail --location --retry 2 --max-time 120 -o "$tmp" 'https://raw.githubusercontent.com/spikeal8-maker/asa-robotics-studio/a78241b344da053aeee7b893f5c2ac236753a653/main.html'
printf '%s  %s\n' 'd68587e5a75a4ee6978ae9c51209f1ca45d526c25b728e5d761eccb507d1b5d3' "$tmp" | sha256sum -c
chmod 644 "$tmp"
mv -- "$tmp" site/index.html
gzip -n -9 -c site/index.html > site/index.html.gz
sha256sum site/index.html site/index.html.gz
docker pull "$base"
docker compose -f compose.yaml config -q
docker build --pull=false -t "$image" .
docker image inspect "$image" --format 'IMAGE={{.Id}} SIZE={{.Size}} REVISION={{index .Config.Labels "org.opencontainers.image.revision"}}'
echo 'Runtime image prepared. Create the Compose project using 1Panel, not this script.'
