import type { UsageSnapshot } from "@reintersect/effect/ai";
import type { CodexReadsState, ObservedUsageOptions, VerifyWarmupOptions } from "./types";
import { ModelProvider } from "@reintersect/database";
import { readUsageSnapshot } from "@reintersect/effect/ai";
import { CredentialOwner, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { Array, Duration, Effect, Match, Option } from "effect";
import { codexVerdict, sessionRead, sessionVerdict } from "./classify";

const CODEX_FIRST_READ_DELAY = Duration.seconds(15);

const CODEX_READ_INTERVAL = Duration.seconds(20);

const CODEX_USAGE_READS = 3;

const NO_READS: CodexReadsState = { attempts: 0, snapshots: [] };

const recordObservedUsage = Effect.fn("modelWarmup.recordObservedUsage")(function* ({
  account,
  usage,
}: ObservedUsageOptions) {
  const umc = yield* UserModelCredentialsProvider;

  yield* umc
    .recordUsage({
      owner: CredentialOwner.User({ userId: account.userId }),
      accountId: account.id,
      usage,
      clearsLimit: true,
      throttled: false,
    })
    .pipe(
      Effect.catchTag("UserModelCredentialsProviderError", (error) =>
        Effect.logWarning("Failed to record usage after a model window warm-up", {
          accountId: account.id,
          errorTag: error._tag,
        }),
      ),
    );
});

const recordIfObserved = (
  account: ObservedUsageOptions["account"],
  usage: Option.Option<UsageSnapshot>,
) =>
  Option.match(usage, {
    onNone: () => Effect.void,
    onSome: (snapshot) => recordObservedUsage({ account, usage: snapshot }),
  });

const verdictSnapshot = (evidence: ReadonlyArray<UsageSnapshot>) =>
  Option.orElse(
    Array.findLast(evidence, (snapshot) => Option.isSome(sessionRead(snapshot))),
    () => Array.last(evidence),
  );

const headerUsage = ({ account, modelId, sent }: VerifyWarmupOptions) =>
  readUsageSnapshot({
    provider: account.provider,
    headers: sent.headers,
    modelId: Option.some(modelId),
  });

const verifyClaude = Effect.fn("modelWarmup.verifyClaude")(function* (
  options: VerifyWarmupOptions,
) {
  const usage = headerUsage(options);

  yield* recordIfObserved(options.account, usage);

  return sessionVerdict({
    sentAt: options.sent.sentAt,
    session: Option.flatMap(usage, ({ session }) => session),
  });
});

const verifyCodex = Effect.fn("modelWarmup.verifyCodex")(function* (options: VerifyWarmupOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const { account, sent } = options;
  const verdictOf = (observed: ReadonlyArray<UsageSnapshot>) =>
    codexVerdict({ sentAt: sent.sentAt, reads: Array.filterMap(observed, sessionRead) });
  const unreadable = (errorTag: string) =>
    Effect.logWarning("Could not read usage after a model window warm-up", {
      accountId: account.id,
      errorTag,
    }).pipe(Effect.as(Option.none<UsageSnapshot>()));
  const readUsage = umc
    .fetchAccountUsage({
      owner: CredentialOwner.User({ userId: account.userId }),
      credentialsType: account.provider,
      accountId: account.id,
    })
    .pipe(
      Effect.catchTags({
        UserModelCredentialsProviderError: (error) => unreadable(error._tag),
        UserModelCredentialsAdapterError: (error) => unreadable(error._tag),
        LocalModelCredentialsStaleError: (error) => unreadable(error._tag),
        LocalModelCredentialsUnreadableError: (error) => unreadable(error._tag),
      }),
    );

  yield* Effect.sleep(CODEX_FIRST_READ_DELAY);

  const { attempts, snapshots } = yield* Effect.iterate(NO_READS, {
    while: (state) =>
      state.attempts < CODEX_USAGE_READS && verdictOf(state.snapshots).outcome === "Unverified",
    body: (state) =>
      Effect.sleep(CODEX_READ_INTERVAL).pipe(
        Effect.when(() => state.attempts > 0),
        Effect.zipRight(readUsage),
        Effect.map((read) => ({
          attempts: state.attempts + 1,
          snapshots: Array.appendAll(state.snapshots, Option.toArray(read)),
        })),
      ),
  });
  const evidence = Array.match(snapshots, {
    onEmpty: () => Option.toArray(headerUsage(options)),
    onNonEmpty: (reads) => reads,
  });

  yield* Effect.annotateCurrentSpan({
    "model_warmup.usage_reads": attempts,
    "model_warmup.usage_observed": snapshots.length,
  });
  yield* recordIfObserved(account, verdictSnapshot(evidence));

  return verdictOf(evidence);
});

export const verifyWarmup = (options: VerifyWarmupOptions) =>
  Match.value(options.account.provider).pipe(
    Match.when(ModelProvider.AnthropicClaudeCode, () => verifyClaude(options)),
    Match.when(ModelProvider.OpenAICodex, () => verifyCodex(options)),
    Match.exhaustive,
  );
