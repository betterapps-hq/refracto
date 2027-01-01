#!/bin/bash
# Publish the same tarballs exercised by the consumer project. Never bump or push main here.
set -euo pipefail

case "$1" in
  --dry-run) base=HEAD ;;
  --publish) base="$GITHUB_SHA^1" ;;
  *) exit 2 ;;
esac

for folder in packages/refracto{,-container,-cli,-cloudflare}; do
  manifest="$folder/package.json"
  name=$(jq -r .name "$manifest")
  version=$(jq -r .version "$manifest")
  if [[ "$(git show "$base:$manifest" | jq -r .version)" == "$version" ]]; then
    continue
  fi

  tag="${name}_v$version"
  tarball="$2/better-apps-${name##*/}-$version.tgz"
  test -s "$tarball"
  if [[ "$1" == --dry-run ]]; then
    npm publish "$tarball" --access public --dry-run
    continue
  fi

  # A retry after a partial release must not try to overwrite an immutable npm version.
  if ! npm view "$name@$version" version --prefer-online --silent >/dev/null; then
    npm publish "$tarball" --access public
  fi
  git push origin "$GITHUB_SHA:refs/tags/$tag"
done
