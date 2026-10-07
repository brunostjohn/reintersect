import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { Effect } from "effect";
import { COMMAND_RUNTIME_DIR } from "./codingCommandRunner";
import { coAuthorTrailer, resolveShellAttribution } from "./codingCommitAttribution";
import { shellQuote } from "./codingWorkspaceHelpers";

export const SHELL_GIT_HOOKS_DIR = `${COMMAND_RUNTIME_DIR}/git-hooks`;

const CHAINED_HOOKS = [
  "applypatch-msg",
  "pre-applypatch",
  "post-applypatch",
  "pre-commit",
  "pre-merge-commit",
  "prepare-commit-msg",
  "commit-msg",
  "post-commit",
  "pre-rebase",
  "post-checkout",
  "post-merge",
  "pre-push",
  "pre-auto-gc",
  "post-rewrite",
  "sendemail-validate",
];

export const HOOK_DISPATCHER = `#!/bin/sh
hook=$(basename "$0")
if [ "$hook" = "prepare-commit-msg" ] && [ -n "$REINTERSECT_GIT_TRAILER" ] && [ -f "$1" ]; then
  if ! grep -qxF "$REINTERSECT_GIT_TRAILER" "$1"; then
    git interpret-trailers --in-place --trailer "$REINTERSECT_GIT_TRAILER" "$1"
  fi
fi
dir=$(git config --local --get core.hooksPath 2>/dev/null || git config --global --get core.hooksPath 2>/dev/null || git config --system --get core.hooksPath 2>/dev/null || true)
if [ -z "$dir" ]; then
  dir="$(git rev-parse --git-common-dir)/hooks"
fi
case "$dir" in
  /*) ;;
  *) dir="$(pwd)/$dir" ;;
esac
if [ "$dir" != "$(dirname "$0")" ] && [ -x "$dir/$hook" ]; then
  exec "$dir/$hook" "$@"
fi
exit 0
`;

const INSTALL_HOOKS = `set -e
mkdir -p ${shellQuote(SHELL_GIT_HOOKS_DIR)}
printf %s ${shellQuote(Buffer.from(HOOK_DISPATCHER).toString("base64"))} | base64 -d > ${shellQuote(`${SHELL_GIT_HOOKS_DIR}/.dispatch.tmp`)}
chmod 755 ${shellQuote(`${SHELL_GIT_HOOKS_DIR}/.dispatch.tmp`)}
mv -f ${shellQuote(`${SHELL_GIT_HOOKS_DIR}/.dispatch.tmp`)} ${shellQuote(`${SHELL_GIT_HOOKS_DIR}/.dispatch`)}
for hook in ${CHAINED_HOOKS.join(" ")}; do ln -sfn .dispatch ${shellQuote(SHELL_GIT_HOOKS_DIR)}/"$hook"; done`;

interface ShellIdentity {
  readonly name: string;
  readonly email: string;
}

interface ShellGitEnvironmentOptions {
  readonly author: ShellIdentity;
  readonly committer: ShellIdentity;
}

export const shellGitEnvironment = ({ author, committer }: ShellGitEnvironmentOptions) => ({
  GIT_AUTHOR_NAME: author.name,
  GIT_AUTHOR_EMAIL: author.email,
  GIT_COMMITTER_NAME: committer.name,
  GIT_COMMITTER_EMAIL: committer.email,
  REINTERSECT_GIT_TRAILER: coAuthorTrailer(committer),
  GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "core.hooksPath",
  GIT_CONFIG_VALUE_0: SHELL_GIT_HOOKS_DIR,
});

export const prepareShellGit = Effect.fn("codingWorkspace.prepareShellGit")(
  function* (wrapper: VercelSandboxInstance) {
    const installed = yield* wrapper.executeCommand({ command: INSTALL_HOOKS });
    if (installed.exitCode !== 0) {
      yield* Effect.logWarning("Could not install the shell Git hooks", {
        exitCode: installed.exitCode,
      });

      return {};
    }

    const attribution = yield* resolveShellAttribution;

    return shellGitEnvironment({ author: attribution.author, committer: attribution.committer });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Shell commits will not carry attribution this turn", { cause }).pipe(
      Effect.as({}),
    ),
  ),
);
