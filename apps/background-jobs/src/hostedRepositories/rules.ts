import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type {
  HarnessSandboxSession,
  HostedRepositoryGitCredential,
  VercelSandboxInstance,
} from "@reintersect/effect/services";
import {
  createCredentialRequestTransformation,
  generateSandboxCredentialPlaceholder,
} from "@ai-sdk/harness/utils";
import { basicAuthorization, HarnessCredentialBrokerError } from "@reintersect/effect/services";
import { Effect, Equal, Option, Redacted, Ref, Utils } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { SANDBOX_WORKSPACE_DIR } from "#services/codingWorkspaceTypes";

const RULE_FAILED = "The sandbox could not install the hosted repository credential rule";

export const hostedRepositoryPlaceholder = Effect.sync(generateSandboxCredentialPlaceholder);

export const hostedRepositoryPlaceholderHeader = (username: string, placeholder: string) =>
  `Authorization: ${Redacted.value(basicAuthorization(username, Redacted.make(placeholder)))}`;

interface HostedRepositoryRuleOptions {
  readonly credential: HostedRepositoryGitCredential;
  readonly placeholder: string;
}

export const hostedRepositoryRule = ({ credential, placeholder }: HostedRepositoryRuleOptions) =>
  createCredentialRequestTransformation({
    matchUrl: credential.remoteUrl,
    matchHeaders: {
      authorization: Redacted.value(
        basicAuthorization(credential.username, Redacted.make(placeholder)),
      ),
    },
    transformHeaders: { authorization: Redacted.value(credential.authorization) },
  });

const isHostedRepositoryRule = ({ credential, placeholder }: HostedRepositoryRuleOptions) => {
  const { match } = hostedRepositoryRule({ credential, placeholder });

  return (rule: HarnessV1RequestTransformation) =>
    Utils.structuralRegion(() => Equal.equals(rule.match, match));
};

export const hostedRepositoryRuleSession = Effect.fn("hostedRepositories.ruleSession")(function* (
  sandbox: VercelSandboxInstance,
  placeholder: string,
) {
  const conversation = yield* Effect.serviceOption(CodingConversationContext);

  const turnSession = yield* Option.flatMapNullable(
    conversation,
    ({ pushRules }) => pushRules,
  ).pipe(Option.match({ onNone: () => Effect.succeedNone, onSome: Ref.get }));
  if (Option.isSome(turnSession)) return turnSession.value;

  return yield* sandbox.harnessSession({
    workingDirectory: SANDBOX_WORKSPACE_DIR,
    environment: {},
    credential: Redacted.make(placeholder),
  });
});

interface InstallHostedRepositoryRuleOptions extends HostedRepositoryRuleOptions {
  readonly rules: HarnessSandboxSession;
}

export const installHostedRepositoryRule = Effect.fn("hostedRepositories.installRule")(function* ({
  rules,
  credential,
  placeholder,
}: InstallHostedRepositoryRuleOptions) {
  const add = yield* Effect.fromNullable(rules.session.addRequestTransformations).pipe(
    Effect.mapError(() => new HarnessCredentialBrokerError({ message: RULE_FAILED })),
  );

  yield* Effect.tryPromise({
    try: () => Promise.resolve(add([hostedRepositoryRule({ credential, placeholder })])),
    catch: () => new HarnessCredentialBrokerError({ message: RULE_FAILED }),
  });
});

export const withdrawHostedRepositoryRule = Effect.fn("hostedRepositories.withdrawRule")(
  ({ rules, credential, placeholder }: InstallHostedRepositoryRuleOptions) =>
    rules.withdrawRequestTransformations(isHostedRepositoryRule({ credential, placeholder })),
);
