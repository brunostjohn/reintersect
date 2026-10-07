import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { PushRepository } from "./codingWorkspacePushTypes";
import { Effect, Option, Redacted, Ref } from "effect";
import {
  githubPushHeader,
  githubPushPlaceholder,
  installGithubPushRule,
  withdrawGithubPushRule,
} from "#ai/harness/harnessGithubAccess";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { repositoryGitUrl } from "./codingWorkspaceGitIsolation";
import { runPush } from "./codingWorkspacePushCommand";
import { SANDBOX_WORKSPACE_DIR } from "./codingWorkspaceTypes";

const RULES_UNAVAILABLE = "The coding environment couldn't prepare the credential for this push.";

const rulesUnavailable = () =>
  new CodingEnvironmentUnavailableError({ message: RULES_UNAVAILABLE });

const pushRuleSession = Effect.fn("codingWorkspace.pushRuleSession")(function* (
  sandbox: VercelSandboxInstance,
  placeholder: string,
) {
  const { pushRules } = yield* CodingConversationContext;

  const turnSession = yield* Option.match(Option.fromNullable(pushRules), {
    onNone: () => Effect.succeedNone,
    onSome: Ref.get,
  });
  if (Option.isSome(turnSession)) return turnSession.value;

  return yield* sandbox
    .harnessSession({
      workingDirectory: SANDBOX_WORKSPACE_DIR,
      environment: {},
      credential: Redacted.make(placeholder),
    })
    .pipe(Effect.catchTag("HarnessCredentialBrokerError", rulesUnavailable));
});

interface PushWithCredentialOptions {
  readonly repository: PushRepository;
  readonly fullName: string;
  readonly installationId: string;
  readonly repositoryId: string;
  readonly branch: string;
  readonly source: string;
  readonly expected: string;
  readonly workflows: boolean;
}

export const pushWithCredential = Effect.fn("codingWorkspace.pushWithCredential")(function* (
  options: PushWithCredentialOptions,
) {
  const github = yield* GithubCoding;

  const placeholder = yield* githubPushPlaceholder;
  const rules = yield* pushRuleSession(options.repository.sandbox, placeholder);
  const header = githubPushHeader(placeholder);

  yield* Effect.annotateCurrentSpan({
    "github.repository_id": options.repositoryId,
    "github.push.workflows": options.workflows,
    "github.push.create": options.expected === "",
  });

  yield* Effect.acquireUseRelease(
    github.pushCredential({
      installationId: options.installationId,
      repositoryId: options.repositoryId,
      workflows: options.workflows,
    }),
    ({ token }) =>
      installGithubPushRule({ harnessSandbox: rules, placeholder, token }).pipe(
        Effect.catchTag("HarnessCredentialBrokerError", rulesUnavailable),
        Effect.zipRight(
          runPush(options.repository, {
            url: repositoryGitUrl(options.fullName),
            branch: options.branch,
            source: options.source,
            expected: options.expected,
            header,
            sensitiveValues: [placeholder, header],
          }),
        ),
      ),
    ({ token }) =>
      github.revokeCredential(token).pipe(
        Effect.catchTag("CodingGithubUnavailableError", (error) =>
          Effect.logWarning("Could not revoke the push credential", { message: error.message }),
        ),
        Effect.ensuring(
          withdrawGithubPushRule({ harnessSandbox: rules, placeholder }).pipe(
            Effect.catchTag("HarnessCredentialBrokerError", (error) =>
              Effect.logWarning("Could not withdraw the push credential rule", {
                message: error.message,
              }),
            ),
          ),
        ),
      ),
  );
});
