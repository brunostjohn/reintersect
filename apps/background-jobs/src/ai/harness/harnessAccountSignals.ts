import type { HarnessKind } from "@reintersect/effect/ai/harness";
import {
  AccountFailover,
  CredentialOwner,
  markBoundAccount,
  modelFamily,
  UserModelCredentialsProvider,
  usageLimitUntil,
} from "@reintersect/effect/services";
import { Clock, Effect, Option, Schema } from "effect";
import {
  familyOf,
  HarnessAccountDecision,
  readHarnessAccountSignal,
} from "./harnessAccountSignalReading";
import { HarnessAccountSignal } from "./harnessAccountSignalSchemas";
import { HARNESS_PROVIDERS } from "./harnessCredentials";

export interface ObserveHarnessAccountSignalOptions {
  readonly userId: string;
  readonly kind: HarnessKind;
  readonly accountRowId: string;
  readonly conversationId: string;
  readonly modelId: string;
  readonly raw: unknown;
}

interface ObserveSignalOptions extends Omit<ObserveHarnessAccountSignalOptions, "raw"> {
  readonly signal: HarnessAccountSignal;
}

const observeSignal = Effect.fn("harness.observeAccountSignal")(function* ({
  userId,
  kind,
  accountRowId,
  conversationId,
  modelId,
  signal,
}: ObserveSignalOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const now = yield* Clock.currentTimeMillis;

  const provider = HARNESS_PROVIDERS[kind];
  const { usage, allowed, decision } = readHarnessAccountSignal(
    signal,
    modelFamily(provider, modelId),
  );
  const limited = HarnessAccountDecision.$is("Limited")(decision);

  yield* Effect.transposeMapOption(usage, (observed) =>
    umc
      .recordUsage({
        owner: CredentialOwner.User({ userId }),
        accountId: accountRowId,
        usage: observed,
        clearsLimit: allowed && !limited,
        throttled: !limited,
      })
      .pipe(
        Effect.catchTag("UserModelCredentialsProviderError", (error) =>
          Effect.logWarning("Failed to record harness account usage", {
            accountId: accountRowId,
            errorTag: error._tag,
          }),
        ),
      ),
  );
  yield* HarnessAccountDecision.$match(decision, {
    Continue: () => Effect.void,
    SwitchEarly: () => Effect.void,
    Limited: ({ scope, resetsAt }) => {
      const until = usageLimitUntil(resetsAt, now);

      return markBoundAccount({
        owner: CredentialOwner.User({ userId }),
        provider,
        accountId: accountRowId,
        affinityKey: Option.some(conversationId),
        family: familyOf(scope),
        decision:
          scope === "account"
            ? AccountFailover.Limit({ until })
            : AccountFailover.LimitModel({ until }),
      });
    },
  });

  yield* Effect.annotateCurrentSpan({
    "harness.kind": kind,
    "harness.account_signal": signal._tag,
    "harness.account_decision": decision._tag,
    "model_accounts.account_id": accountRowId,
  });

  return decision;
});

export const harnessSignalResets = (raw: unknown, family: Option.Option<string>) =>
  Option.map(
    Schema.decodeUnknownOption(HarnessAccountSignal)(raw),
    (signal) => readHarnessAccountSignal(signal, family).resets,
  );

export const observeHarnessAccountSignal = ({
  raw,
  ...options
}: ObserveHarnessAccountSignalOptions) =>
  Option.match(Schema.decodeUnknownOption(HarnessAccountSignal)(raw), {
    onNone: () => Effect.succeed(HarnessAccountDecision.Continue()),
    onSome: (signal) => observeSignal({ ...options, signal }),
  });
