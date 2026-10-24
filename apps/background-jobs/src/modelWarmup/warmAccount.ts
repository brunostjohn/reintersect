import type {
  CurrentStateOptions,
  ModelWarmupOutcome,
  SendAndVerifyOptions,
  WarmAccountPayload,
  WarmupAccountState,
  WarmupAttempt,
  WarmupAttemptFailure,
  WarmupVerdict,
} from "./types";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { CredentialOwner, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option, pipe, Schedule } from "effect";
import { observedAccount, preSendOutcome } from "./classify";
import { failureOutcome, isTransientFailure } from "./failure";
import { isPastGrace } from "./grace";
import { resolveWarmupModel } from "./model";
import { recordWarmupOutcome } from "./record";
import { WarmupSender } from "./sender";
import { verifyWarmup } from "./verify";

const WARMUP_ATTEMPT_RETRY = Schedule.exponential("5 seconds").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

const isRetryableAttempt = (failure: WarmupAttemptFailure) =>
  failure._tag === "WarmupModelListFailed" || isTransientFailure(failure);

const attemptFailureOutcome = (failure: WarmupAttemptFailure) =>
  Match.valueTags(failure, {
    WarmupModelListFailed: (): ModelWarmupOutcome => "Failed",
    WarmupSendFailed: failureOutcome,
  });

const skipVerdict = (outcome: ModelWarmupOutcome, account: WarmupAccountState): WarmupVerdict => ({
  outcome,
  resetsAt:
    outcome === "AlreadyRunning" ? Option.fromNullable(account.sessionResetsAt) : Option.none(),
});

const freshCodexState = Effect.fn("modelWarmup.freshCodexState")(function* ({
  account,
  now,
}: CurrentStateOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const unreadable = (errorTag: string) =>
    Effect.logWarning("Fell back to stored usage before a model window warm-up", {
      accountId: account.id,
      errorTag,
    }).pipe(Effect.as(Option.none()));
  const usage = yield* umc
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

  yield* Effect.transposeMapOption(usage, (snapshot) =>
    umc
      .recordUsage({
        owner: CredentialOwner.User({ userId: account.userId }),
        accountId: account.id,
        usage: snapshot,
        clearsLimit: false,
        throttled: false,
      })
      .pipe(
        Effect.catchTag("UserModelCredentialsProviderError", (error) =>
          Effect.logWarning("Failed to record usage before a model window warm-up", {
            accountId: account.id,
            errorTag: error._tag,
          }),
        ),
      ),
  );

  return Option.match(usage, {
    onNone: (): WarmupAccountState => account,
    onSome: (snapshot) => observedAccount({ account, usage: snapshot, now }),
  });
});

const currentState = (options: CurrentStateOptions) =>
  Match.value(options.account.provider).pipe(
    Match.when(ModelProvider.OpenAICodex, () => freshCodexState(options)),
    Match.when(ModelProvider.AnthropicClaudeCode, () =>
      Effect.succeed<WarmupAccountState>(options.account),
    ),
    Match.exhaustive,
  );

const sendAndVerify = Effect.fn("modelWarmup.sendAndVerify")(function* ({
  account,
  plannedAt,
}: SendAndVerifyOptions) {
  const sender = yield* WarmupSender;

  const unsent = (outcome: ModelWarmupOutcome) =>
    Effect.map(
      Clock.currentTimeMillis,
      (at): WarmupAttempt => ({ at, verdict: { outcome, resetsAt: Option.none() } }),
    );

  return yield* resolveWarmupModel(account).pipe(
    Effect.flatMap((resolved) =>
      Effect.transposeMapOption(resolved, (model) =>
        sender
          .send({
            userId: account.userId,
            provider: account.provider,
            accountId: account.id,
            ...model,
          })
          .pipe(Effect.map((sent) => ({ modelId: model.model.id, sent }))),
      ),
    ),
    Effect.retry({
      schedule: WARMUP_ATTEMPT_RETRY,
      while: (failure) =>
        Effect.map(
          Clock.currentTimeMillis,
          (now) => isRetryableAttempt(failure) && !isPastGrace({ plannedAt, now }),
        ),
    }),
    Effect.tapErrorTag("WarmupSendFailed", ({ reason }) =>
      Effect.logWarning("A model window warm-up send failed", { accountId: account.id, reason }),
    ),
    Effect.matchEffect({
      onFailure: (failure) => unsent(attemptFailureOutcome(failure)),
      onSuccess: (attempt) =>
        Option.match(attempt, {
          onNone: () => unsent("Failed"),
          onSome: ({ modelId, sent }) =>
            Effect.map(
              verifyWarmup({ account, modelId, sent }),
              (verdict): WarmupAttempt => ({ at: sent.sentAt, verdict }),
            ),
        }),
    }),
  );
});

export const warmAccount = Effect.fn("modelWarmup.warmAccount")(function* ({
  authId,
  userId,
  dayLocal,
  plannedAt,
}: WarmAccountPayload) {
  const db = yield* PrismaService;

  const [found, schedule] = yield* Effect.all([
    db.thirdPartyModelAuth.findFirst({
      where: { id: authId, userId },
      select: {
        id: true,
        provider: true,
        warmupDayLocal: true,
        refreshFailedAt: true,
        usingExtraUsage: true,
        sessionUsedPercent: true,
        sessionResetsAt: true,
        weeklyUsedPercent: true,
        weeklyResetsAt: true,
        usageObservedAt: true,
        limitedUntil: true,
      },
    }),
    db.modelLimitSchedule.findUnique({
      where: { userId },
      select: { enabled: true, providers: true },
    }),
  ]);
  const due = pipe(
    Option.fromNullable(found),
    Option.filter(({ provider }) =>
      Option.exists(
        Option.fromNullable(schedule),
        ({ enabled, providers }) => enabled && Array.contains(providers, provider),
      ),
    ),
    Option.filter(({ warmupDayLocal }) => warmupDayLocal === null || warmupDayLocal < dayLocal),
  );

  if (Option.isNone(due)) {
    return yield* Effect.logDebug("Skipped a model window warm-up that is no longer due", {
      authId,
      dayLocal,
    });
  }

  const account = { ...due.value, userId };
  const ref = { id: account.id, userId, provider: account.provider };
  const record = ({ at, verdict }: WarmupAttempt) =>
    recordWarmupOutcome({
      account: ref,
      dayLocal,
      plannedAt,
      outcome: verdict.outcome,
      at,
      resetsAt: verdict.resetsAt,
    }).pipe(Effect.asVoid);
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({ "model_warmup.provider": account.provider });

  if (isPastGrace({ plannedAt, now })) {
    return yield* record({ at: now, verdict: skipVerdict("Missed", account) });
  }

  const state = yield* currentState({ account, now });
  const skipped = preSendOutcome({ account: state, now });

  if (Option.isSome(skipped)) {
    return yield* record({ at: now, verdict: skipVerdict(skipped.value, state) });
  }

  return yield* sendAndVerify({ account: ref, plannedAt }).pipe(Effect.flatMap(record));
});

export const recordWarmupFailure = Effect.fn("modelWarmup.recordFailure")(function* ({
  authId,
  userId,
  dayLocal,
  plannedAt,
}: WarmAccountPayload) {
  const db = yield* PrismaService;

  const found = yield* db.thirdPartyModelAuth.findFirst({
    where: { id: authId, userId },
    select: { id: true, provider: true },
  });
  const at = yield* Clock.currentTimeMillis;

  yield* Option.match(Option.fromNullable(found), {
    onNone: () => Effect.void,
    onSome: (account) =>
      recordWarmupOutcome({
        account: { ...account, userId },
        dayLocal,
        plannedAt,
        outcome: "Failed",
        at,
        resetsAt: Option.none(),
      }),
  });
});
