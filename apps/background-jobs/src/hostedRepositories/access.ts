import type { HostedGitRemote, WithHostedRepositoryAccessOptions } from "./types";
import { HostedRepositories } from "@reintersect/effect/services";
import { Effect } from "effect";
import { HostedRepositoryRulesUnavailableError } from "./errors";
import {
  hostedRepositoryPlaceholder,
  hostedRepositoryPlaceholderHeader,
  hostedRepositoryRuleSession,
  installHostedRepositoryRule,
  withdrawHostedRepositoryRule,
} from "./rules";

const RULES_UNAVAILABLE = "The sandbox couldn't prepare the credential for this repository";

export const withHostedRepositoryAccess = <A, E, R>(
  { sandbox, repository, access }: WithHostedRepositoryAccessOptions,
  use: (remote: HostedGitRemote) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const repositories = yield* HostedRepositories;

    const rulesUnavailable = () =>
      new HostedRepositoryRulesUnavailableError({
        repositoryId: repository.id,
        message: RULES_UNAVAILABLE,
      });
    const placeholder = yield* hostedRepositoryPlaceholder;
    const rules = yield* hostedRepositoryRuleSession(sandbox, placeholder).pipe(
      Effect.catchTag("HarnessCredentialBrokerError", () => Effect.fail(rulesUnavailable())),
    );
    const credential = yield* repositories.credentialsFor({ repository, access });

    yield* Effect.acquireRelease(
      installHostedRepositoryRule({ rules, credential, placeholder }).pipe(
        Effect.catchTag("HarnessCredentialBrokerError", () => Effect.fail(rulesUnavailable())),
      ),
      () =>
        withdrawHostedRepositoryRule({ rules, credential, placeholder }).pipe(
          Effect.catchTag("HarnessCredentialBrokerError", (error) =>
            Effect.logWarning("Could not withdraw the hosted repository credential rule", {
              repositoryId: repository.id,
              message: error.message,
            }),
          ),
        ),
    );

    const header = hostedRepositoryPlaceholderHeader(credential.username, placeholder);

    return yield* use({
      url: credential.remoteUrl,
      header,
      sensitiveValues: [placeholder, header],
    });
  }).pipe(
    Effect.scoped,
    Effect.withSpan("hostedRepositories.withAccess", {
      attributes: { "hosted_repository.id": repository.id, "hosted_repository.access": access },
    }),
  );
