import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { AIProviderCause } from "@reintersect/effect/errors";
import { ModelProvider } from "@reintersect/database";
import {
  HarnessCredentialsMissingError,
  HarnessCredentialsStaleError,
} from "@reintersect/effect/errors";
import {
  credentialRefreshes,
  failoverDecision,
  markFailedAccount,
  modelFamily,
  selectAccount,
  UserModelCredentialsProvider,
  writeBinding,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import {
  Array,
  Clock,
  Duration,
  Effect,
  Equal,
  HashSet,
  Option,
  Redacted,
  Ref,
  Schedule,
  Stream,
} from "effect";

export const HARNESS_CREDENTIAL_ROTATION_INTERVAL = Duration.seconds(60);

export const HARNESS_PROVIDERS = {
  claudeCode: ModelProvider.AnthropicClaudeCode,
  codex: ModelProvider.OpenAICodex,
} as const satisfies Record<HarnessKind, ModelProvider>;

const STALE_MESSAGE = "The linked subscription could not be refreshed and must be reconnected.";
const MISSING_MESSAGE = "No subscription is linked for this agent.";

const credentialFailures = (provider: ModelProvider) => {
  const stale = () =>
    Effect.fail(new HarnessCredentialsStaleError({ provider, message: STALE_MESSAGE }));
  const missing = () =>
    Effect.fail(new HarnessCredentialsMissingError({ provider, message: MISSING_MESSAGE }));

  return {
    stale,
    missing,
    accounts: {
      LocalModelCredentialsUnreadableError: missing,
      UserModelCredentialsAdapterError: stale,
      UserModelCredentialsProviderError: stale,
      LocalModelCredentialsStaleError: stale,
    },
  };
};

export interface ReadHarnessCredentialsOptions {
  readonly userId: string;
  readonly kind: HarnessKind;
  readonly accountRowId: string;
}

export const readHarnessCredentials = Effect.fn("harness.readCredentials")(function* ({
  userId,
  kind,
  accountRowId,
}: ReadHarnessCredentialsOptions) {
  const credentials = yield* UserModelCredentialsProvider;

  const provider = HARNESS_PROVIDERS[kind];
  const failures = credentialFailures(provider);
  const account = yield* credentials
    .getCredentials({ userId, credentialsType: provider, accountId: accountRowId })
    .pipe(
      Effect.flatten,
      Effect.catchTags({ ...failures.accounts, NoSuchElementException: failures.missing }),
    );

  return {
    accountRowId,
    accessToken: Redacted.make(account.accessToken),
    accountId: Option.fromNullable(account.accountId),
  };
});

export interface ResolveHarnessCredentialsOptions {
  readonly userId: string;
  readonly kind: HarnessKind;
  readonly conversationId: string;
  readonly modelId: string;
}

export const resolveHarnessCredentials = Effect.fn("harness.resolveCredentials")(function* ({
  userId,
  kind,
  conversationId,
  modelId,
}: ResolveHarnessCredentialsOptions) {
  const credentials = yield* UserModelCredentialsProvider;

  const provider = HARNESS_PROVIDERS[kind];
  const failures = credentialFailures(provider);
  const selected = yield* selectAccount({
    userId,
    provider,
    modelId: Option.some(modelId),
    affinityKey: Option.some(conversationId),
    exclude: HashSet.empty(),
  }).pipe(Effect.catchTags(failures.accounts));

  if (Option.isNone(selected)) {
    const accounts = yield* credentials
      .listAccounts({ userId, credentialsType: provider })
      .pipe(Effect.catchTags(failures.accounts));

    return yield* Array.some(accounts, ({ refreshFailedAt }) => Option.isSome(refreshFailedAt))
      ? failures.stale()
      : failures.missing();
  }

  return yield* readHarnessCredentials({ userId, kind, accountRowId: selected.value.id });
});

export interface KeepCredentialFreshOptions<E> extends ReadHarnessCredentialsOptions {
  readonly conversationId: string;
  readonly current: Ref.Ref<Redacted.Redacted<string>>;
  readonly reissue: (next: Redacted.Redacted<string>) => Effect.Effect<void, E>;
}

export const keepCredentialFresh = Effect.fn("harness.keepCredentialFresh")(function* <E>({
  userId,
  kind,
  accountRowId,
  conversationId,
  current,
  reissue,
}: KeepCredentialFreshOptions<E>) {
  const rotate = Effect.gen(function* () {
    yield* writeBinding({
      userId,
      provider: HARNESS_PROVIDERS[kind],
      affinityKey: conversationId,
      accountId: accountRowId,
    });

    const { accessToken } = yield* readHarnessCredentials({ userId, kind, accountRowId });
    const previous = yield* Ref.get(current);

    if (Equal.equals(accessToken, previous)) return;

    yield* reissue(accessToken);
    yield* Ref.set(current, accessToken);
  }).pipe(
    logAndIgnoreFailure({ label: "Failed to rotate the harness credential", context: { kind } }),
    Effect.withSpan("harness.rotateCredential", { attributes: { "harness.kind": kind } }),
  );

  const ticks = Stream.fromSchedule(
    Schedule.jittered(Schedule.spaced(HARNESS_CREDENTIAL_ROTATION_INTERVAL)),
  );
  const refreshes = credentialRefreshes(accountRowId).pipe(
    Stream.catchAll((cause) =>
      Stream.fromEffect(
        Effect.logWarning("Stopped listening for harness credential refreshes", { cause, kind }),
      ).pipe(Stream.drain),
    ),
  );

  return yield* Stream.merge(ticks, refreshes).pipe(
    Stream.runForEach(() => rotate),
    Effect.forkScoped,
  );
});

export interface MarkHarnessAccountOptions extends ReadHarnessCredentialsOptions {
  readonly modelId: string;
  readonly cause: AIProviderCause;
}

export const markHarnessAccount = Effect.fn("harness.markAccount")(function* ({
  userId,
  kind,
  accountRowId,
  modelId,
  cause,
}: MarkHarnessAccountOptions) {
  const now = yield* Clock.currentTimeMillis;

  yield* Option.match(failoverDecision(cause, now), {
    onNone: () => Effect.void,
    onSome: (decision) =>
      markFailedAccount({
        userId,
        accountId: accountRowId,
        family: modelFamily(HARNESS_PROVIDERS[kind], modelId),
        decision,
      }),
  });
});
