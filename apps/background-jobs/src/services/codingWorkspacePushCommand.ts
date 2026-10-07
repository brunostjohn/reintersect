import type { PushRepository } from "./codingWorkspacePushTypes";
import { redactSecrets } from "@reintersect/effect/utils";
import { Duration, Effect, Match } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { ISOLATED_GIT, isolatedGitEnvironment } from "./codingWorkspaceGitIsolation";
import { environmentFailure } from "./codingWorkspaceHelpers";

const PUSH_TIMEOUT = Duration.seconds(60);
const PUSH_LOW_SPEED_BYTES_PER_SECOND = "1000";
const PUSH_LOW_SPEED_SECONDS = "20";
const PUSH_OUTPUT_LIMIT = 4000;

const LEASE_REJECTED = /stale info|fetch first|non-fast-forward/iu;
const WORKFLOWS_REJECTED = /workflows?` permission|create or update workflow/iu;
const RULES_REJECTED = /GH006|GH013|protected branch|rule violations?/iu;

interface PushArgumentsOptions {
  readonly url: string;
  readonly branch: string;
  readonly source: string;
  readonly expected: string;
}

export const pushArguments = ({ url, branch, source, expected }: PushArgumentsOptions) => [
  "push",
  "--no-verify",
  "--no-follow-tags",
  "--recurse-submodules=no",
  "--porcelain",
  `--force-with-lease=refs/heads/${branch}:${expected}`,
  url,
  `${source}:refs/heads/${branch}`,
];

interface PushEnvironmentOptions {
  readonly url: string;
  readonly header: string;
}

export const pushEnvironment = ({ url, header }: PushEnvironmentOptions) =>
  isolatedGitEnvironment({
    url,
    header,
    settings: [
      [`http.${url}.lowSpeedLimit`, PUSH_LOW_SPEED_BYTES_PER_SECOND],
      [`http.${url}.lowSpeedTime`, PUSH_LOW_SPEED_SECONDS],
    ],
  });

interface PushFailureOptions {
  readonly branch: string;
  readonly output: string;
}

export const pushFailure = ({ branch, output }: PushFailureOptions) =>
  Match.value(output).pipe(
    Match.when(
      (text) => LEASE_REJECTED.test(text),
      () =>
        new CodingActionableError({
          code: "BRANCH_MOVED",
          message: `GitHub's copy of ${branch} changed while Reintersect was pushing it.`,
          context: output,
          suggestedRecovery:
            "Submit again. If someone else is pushing to this branch, run git fetch origin, rebase onto or merge their work, then submit.",
        }),
    ),
    Match.when(
      (text) => WORKFLOWS_REJECTED.test(text),
      () =>
        new CodingActionableError({
          code: "WORKFLOWS_PERMISSION_MISSING",
          message: `GitHub refused to let Reintersect change workflow files on ${branch}.`,
          context: output,
          suggestedRecovery:
            "Tell the user an owner of the GitHub organization must approve the Reintersect App's workflows permission, or leave .github/workflows unchanged.",
        }),
    ),
    Match.when(
      (text) => RULES_REJECTED.test(text),
      () =>
        new CodingActionableError({
          code: "PROTECTED_BRANCH",
          message: `A GitHub rule on ${branch} rejected the push.`,
          context: output,
          suggestedRecovery:
            "Tell the user what GitHub reported. Pushing again won't help until the rule allows it.",
        }),
    ),
    Match.orElse(
      () =>
        new CodingActionableError({
          code: "PUSH_REJECTED",
          message: `Git couldn't push ${branch} to GitHub.`,
          context: output,
          suggestedRecovery: "Fix what Git reported, then submit again.",
        }),
    ),
  );

interface RunPushOptions extends PushArgumentsOptions, PushEnvironmentOptions {
  readonly sensitiveValues: ReadonlyArray<string>;
}

export const runPush = Effect.fn("codingWorkspace.runPush")(function* (
  repository: PushRepository,
  options: RunPushOptions,
) {
  const pushed = yield* repository.sandbox
    .runCommand({
      command: ISOLATED_GIT,
      args: pushArguments(options),
      cwd: repository.localPath,
      environment: pushEnvironment(options),
      timeoutMs: Duration.toMillis(PUSH_TIMEOUT),
    })
    .pipe(environmentFailure("push the branch to GitHub"));
  if (pushed.exitCode === 0) return;

  return yield* pushFailure({
    branch: options.branch,
    output: redactSecrets(pushed.output, options.sensitiveValues).slice(-PUSH_OUTPUT_LIMIT),
  });
});
