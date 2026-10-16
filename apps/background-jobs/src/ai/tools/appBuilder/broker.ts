import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { BrokerAppBuilderAccessOptions, BrokerSandboxAppBuilderAccessOptions } from "./types";
import { createHash } from "node:crypto";
import { createCredentialRequestTransformation } from "@ai-sdk/harness/utils";
import {
  APP_BUILDER_API_PATH,
  HarnessCredentialBrokerError,
  issueAppBuilderToken,
  revokeAppBuilderToken,
} from "@reintersect/effect/services";
import { backendUrl, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Equal, Option, Redacted, Ref, Utils } from "effect";
import { SANDBOX_WORKSPACE_DIR } from "#services/codingWorkspaceTypes";
import { APP_BUILDER_BROKER_BUDGET, APP_BUILDER_TOKEN_LIFETIME } from "./constants";

const APP_BUILDER_RULE_FAILED = "The sandbox could not install the app builder credential rule";

const API_ORIGIN = backendUrl.replace(/\/+$/u, "");

export const appBuilderEnvironment = { REINTERSECT_BASE_URL: API_ORIGIN };

export const appBuilderPlaceholder = (conversationId: string) =>
  `aisdkhc_${createHash("sha256").update(`reintersect-app-builder:${conversationId}`).digest("base64url")}`;

export const sandboxAppBuilderEnvironment = (conversationId: string) => ({
  ...appBuilderEnvironment,
  REINTERSECT_API_KEY: appBuilderPlaceholder(conversationId),
});

export const appBuilderCredentialRule = (placeholder: string, token: string) =>
  createCredentialRequestTransformation({
    matchUrl: `${API_ORIGIN}${APP_BUILDER_API_PATH}`,
    matchHeaders: { authorization: `Bearer ${placeholder}` },
    transformHeaders: { authorization: `Bearer ${token}` },
  });

const isAppBuilderRule = (placeholder: string) => {
  const { match } = appBuilderCredentialRule(placeholder, placeholder);

  return (rule: HarnessV1RequestTransformation) =>
    Utils.structuralRegion(() => Equal.equals(rule.match, match));
};

export const brokerAppBuilderAccess = Effect.fn("ai.appBuilder.brokerAccess")(
  function* ({ harnessSandbox, user, conversationId, placeholder }: BrokerAppBuilderAccessOptions) {
    const issued = yield* Effect.acquireRelease(
      issueAppBuilderToken({
        grant: {
          memberId: user.memberId,
          userId: user.userId,
          workspaceId: user.orgId,
          conversationId,
        },
        lifetime: APP_BUILDER_TOKEN_LIFETIME,
      }),
      ({ token }) =>
        revokeAppBuilderToken(token).pipe(
          logAndIgnoreFailure({
            label: "Failed to revoke the app builder token",
            context: { conversationId },
          }),
        ),
    );

    yield* Effect.tryPromise({
      try: () =>
        Promise.resolve(
          harnessSandbox.session.addRequestTransformations?.([
            appBuilderCredentialRule(placeholder, Redacted.value(issued.token)),
          ]),
        ),
      catch: () => new HarnessCredentialBrokerError({ message: APP_BUILDER_RULE_FAILED }),
    });
  },
  (effect, { conversationId }) =>
    effect.pipe(
      Effect.timeout(APP_BUILDER_BROKER_BUDGET),
      logAndIgnoreFailure({
        label: "Failed to broker the app builder credential",
        context: { conversationId },
      }),
    ),
);

export const brokerSandboxAppBuilderAccess = Effect.fn("ai.appBuilder.brokerSandboxAccess")(
  function* ({ wrapper, user, conversationId, rules }: BrokerSandboxAppBuilderAccessOptions) {
    const placeholder = appBuilderPlaceholder(conversationId);
    const harnessSandbox = yield* wrapper.harnessSession({
      workingDirectory: SANDBOX_WORKSPACE_DIR,
      environment: {},
      credential: Redacted.make(placeholder),
    });

    yield* Ref.set(rules, Option.some(harnessSandbox));
    yield* Effect.addFinalizer(() =>
      harnessSandbox.withdrawRequestTransformations(isAppBuilderRule(placeholder)).pipe(
        logAndIgnoreFailure({
          label: "Failed to withdraw the app builder credential rule",
          context: { conversationId },
        }),
      ),
    );
    yield* brokerAppBuilderAccess({ harnessSandbox, user, conversationId, placeholder });
  },
  (effect, { conversationId }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Failed to open the app builder sandbox session",
        context: { conversationId },
      }),
    ),
);
