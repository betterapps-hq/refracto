#!/bin/bash
# Use the Action repository's deploy key only for this step.
set -euo pipefail

mode=$1
version=$(jq -r .version packages/refracto/package.json)
if [[ "$mode" == --publish ]]; then
  # Beachball leaves the original checkout in place after it pushes the version commit.
  version=$(git show origin/main:packages/refracto/package.json | jq -r .version)
  [[ "$version" != 0.0.0 && "$(npm view "@better-apps/refracto@$version" version)" == "$version" ]]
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
