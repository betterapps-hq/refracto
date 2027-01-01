#!/bin/bash
# Use the Action repository's deploy key only for this step.
set -euo pipefail

mode=$1
version=$(jq -r .version packages/refracto/package.json)
if [[ "$mode" == --publish ]]; then
  # Beachball leaves the original checkout in place after it pushes the version commit.
  version=$(git show origin/main:packages/refracto/package.json | jq -r .version)
  [[ "$version" != 0.0.0 ]]
  # npm can accept a release several minutes before installs see it.
  deadline=$((SECONDS + 600))
  for package in refracto refracto-cli refracto-container; do
    spec=$(git show "origin/main:packages/$package/package.json" | jq -r '.name + "@" + .version')
    until tarball=$(npm view "$spec" dist.tarball --prefer-online --fetch-retries=0 --fetch-timeout=10000 --silent) &&
      curl --silent --fail --head --max-time 15 "$tarball" > /dev/null; do
      if (( SECONDS >= deadline )); then
        echo "npm still cannot resolve $spec. Retry the Action release once it is available." >&2
        exit 1
      fi
      echo "Waiting for npm to serve $spec"
      sleep 20
    done
  done
fi

: "${DEPLOY_KEY:?Set REFRACTO_ACTION_DEPLOY_KEY in the release environment.}"
eval "$(ssh-agent -s)"
trap 'ssh-agent -k >/dev/null' EXIT
ssh-add - <<< "$DEPLOY_KEY"
unset DEPLOY_KEY
# https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints
echo 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl' > "$RUNNER_TEMP/action-host"
export GIT_SSH_COMMAND="ssh -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$RUNNER_TEMP/action-host"
node packages/refracto/action/publishAction.ts "$mode" "$version" | tee -a "$GITHUB_STEP_SUMMARY"
