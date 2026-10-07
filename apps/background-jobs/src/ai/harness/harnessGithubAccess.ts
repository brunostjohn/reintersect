import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { HarnessSandboxSession } from "@reintersect/effect/services";
import { createHash } from "node:crypto";
import {
  createCredentialRequestTransformation,
  generateSandboxCredentialPlaceholder,
} from "@ai-sdk/harness/utils";
import { HarnessCredentialBrokerError } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import {
  Array,
  Duration,
  Effect,
  Equal,
  Option,
  Record,
  Redacted,
  Schedule,
  Stream,
  Utils,
} from "effect";
import { openedRepositories } from "#services/codingWorkspaceRepositoryResolution";
import { GithubCoding } from "#services/githubCoding";

export const HARNESS_GITHUB_REFRESH_INTERVAL = Duration.minutes(10);

const GITHUB_API_URL = "https://api.github.com";
const GITHUB_GIT_URL = "https://github.com";
const GITHUB_GIT_USER = "x-access-token";
const GITHUB_RULE_FAILED = "The sandbox could not install the GitHub credential rule";
const GITHUB_PUSH_RULE_FAILED = "The sandbox could not install the push credential rule";

export const GITHUB_TOKEN_VARIABLES = ["GH_TOKEN", "GITHUB_TOKEN"] as const;

export const githubPlaceholder = (harnessSessionId: string) =>
  `aisdkhc_${createHash("sha256").update(`reintersect-github:${harnessSessionId}`).digest("base64url")}`;

export const configuresOwnGithubToken = (environment: Readonly<Record<string, string>>) =>
  Array.some(GITHUB_TOKEN_VARIABLES, (name) => Record.has(environment, name));

export const githubEnvironment = (placeholder: string) =>
  Record.fromEntries(Array.map(GITHUB_TOKEN_VARIABLES, (name) => [name, placeholder] as const));

const gitBasic = (token: string) =>
  `Basic ${Buffer.from(`${GITHUB_GIT_USER}:${token}`).toString("base64")}`;

interface GithubCredentialRulesOptions {
  readonly placeholder: string;
  readonly token: string;
}

export const githubCredentialRules = ({ placeholder, token }: GithubCredentialRulesOptions) => [
  createCredentialRequestTransformation({
    matchUrl: GITHUB_API_URL,
    matchHeaders: { authorization: `token ${placeholder}` },
    transformHeaders: { authorization: `token ${token}` },
  }),
  createCredentialRequestTransformation({
    matchUrl: GITHUB_API_URL,
    matchHeaders: { authorization: `Bearer ${placeholder}` },
    transformHeaders: { authorization: `Bearer ${token}` },
  }),
  createCredentialRequestTransformation({
    matchUrl: GITHUB_GIT_URL,
    matchHeaders: { authorization: gitBasic(placeholder) },
    transformHeaders: { authorization: gitBasic(token) },
  }),
];

export const githubPushPlaceholder = Effect.sync(generateSandboxCredentialPlaceholder);

export const githubPushHeader = (placeholder: string) => `Authorization: ${gitBasic(placeholder)}`;

const githubPushRule = ({ placeholder, token }: GithubCredentialRulesOptions) =>
  createCredentialRequestTransformation({
    matchUrl: GITHUB_GIT_URL,
    matchHeaders: { authorization: gitBasic(placeholder) },
    transformHeaders: { authorization: gitBasic(token) },
  });

const isGithubPushRule = (placeholder: string) => {
  const { match } = githubPushRule({ placeholder, token: placeholder });

  return (rule: HarnessV1RequestTransformation) =>
    Utils.structuralRegion(() => Equal.equals(rule.match, match));
};

export interface GithubPushRuleOptions {
  readonly harnessSandbox: HarnessSandboxSession;
  readonly placeholder: string;
}

export interface InstallGithubPushRuleOptions extends GithubPushRuleOptions {
  readonly token: Redacted.Redacted<string>;
}

export const installGithubPushRule = Effect.fn("harness.installGithubPushRule")(function* ({
  harnessSandbox,
  placeholder,
  token,
}: InstallGithubPushRuleOptions) {
  const add = yield* Effect.fromNullable(harnessSandbox.session.addRequestTransformations).pipe(
    Effect.mapError(() => new HarnessCredentialBrokerError({ message: GITHUB_PUSH_RULE_FAILED })),
  );

  yield* Effect.tryPromise({
    try: () =>
      Promise.resolve(add([githubPushRule({ placeholder, token: Redacted.value(token) })])),
    catch: () => new HarnessCredentialBrokerError({ message: GITHUB_PUSH_RULE_FAILED }),
  });
});

export const withdrawGithubPushRule = Effect.fn("harness.withdrawGithubPushRule")(
  ({ harnessSandbox, placeholder }: GithubPushRuleOptions) =>
    harnessSandbox.withdrawRequestTransformations(isGithubPushRule(placeholder)),
);

export interface BrokerGithubAccessOptions {
  readonly harnessSandbox: HarnessSandboxSession;
  readonly orgId: string;
  readonly sandboxId: string;
  readonly placeholder: string;
}

export const brokerGithubAccess = Effect.fn("harness.brokerGithubAccess")(function* ({
  harnessSandbox,
  orgId,
  sandboxId,
  placeholder,
}: BrokerGithubAccessOptions) {
  const github = yield* GithubCoding;

  const install = Effect.gen(function* () {
    const repositories = yield* openedRepositories(sandboxId);
    const credential = yield* github.sandboxCredential({
      orgId,
      repositoryIds: Array.map(repositories, ({ githubRepositoryId }) => githubRepositoryId),
    });

    yield* Option.match(credential, {
      onNone: () => Effect.void,
      onSome: ({ accessToken }) =>
        Effect.tryPromise({
          try: () =>
            Promise.resolve(
              harnessSandbox.session.addRequestTransformations?.(
                githubCredentialRules({ placeholder, token: accessToken }),
              ),
            ),
          catch: () => new HarnessCredentialBrokerError({ message: GITHUB_RULE_FAILED }),
        }),
    });
  }).pipe(
    logAndIgnoreFailure({
      label: "Failed to broker the sandbox GitHub credential",
      context: { sandboxId },
    }),
    Effect.withSpan("harness.installGithubCredential"),
  );

  yield* install;

  return yield* Stream.fromSchedule(
    Schedule.jittered(Schedule.spaced(HARNESS_GITHUB_REFRESH_INTERVAL)),
  ).pipe(
    Stream.runForEach(() => install),
    Effect.forkScoped,
  );
});
