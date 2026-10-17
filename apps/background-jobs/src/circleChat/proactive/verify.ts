import type { ProactiveCandidate } from "./candidate.ts";
import type {
  ProactiveContext,
  ProactiveResult,
  ProactiveSkipReason,
  VerifyProactiveCandidateOptions,
} from "./types.ts";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Duration, Effect, Either, Match, Option } from "effect";
import { openCircle } from "#circleChat/place/circle";
import { connectedCirclePeerId } from "#services/connectedCircles";
import { checkAnswerable } from "./answerable.ts";
import { PROACTIVE_LOCK_PREFIX, proactiveMode } from "./config.ts";
import { loadCircleLedger } from "./ledger.ts";
import { circleLimitReason } from "./limits.ts";
import { loadProactiveCard } from "./load.ts";
import { checkReopens } from "./reopens.ts";
import { checkSameTopic } from "./sameTopic.ts";
import { settleCheck } from "./settle.ts";
import { checkStuck } from "./stuck.ts";

const PROACTIVE_LOCK_WAIT = Duration.seconds(30);

const skipped = (reason: ProactiveSkipReason): ProactiveResult => ({ _tag: "Skipped", reason });

const runCheck = (context: ProactiveContext, candidate: ProactiveCandidate) =>
  Match.value(candidate).pipe(
    Match.tagsExhaustive({
      reopens: ({ messageId }) => checkReopens({ context, messageId }),
      same_topic: () => checkSameTopic(context),
      answerable: ({ messageId }) => checkAnswerable({ context, messageId }),
      stuck: () => checkStuck(context),
    }),
  );

const withProactiveLock = <A, E, R>(teamId: string, effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    yield* redis
      .synchronizedMutex(`${PROACTIVE_LOCK_PREFIX}${teamId}`)
      .awaitLock.pipe(Effect.timeout(PROACTIVE_LOCK_WAIT));

    return yield* effect;
  }).pipe(Effect.scoped);

export const verifyProactiveCandidate = Effect.fn("circleChat.proactive.verify")(function* ({
  teamId,
  requestKey,
  candidate,
}: VerifyProactiveCandidateOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const opened = yield* openCircle(teamId, { work: "local" });

  if (Either.isLeft(opened)) return skipped(opened.left);

  const loaded = yield* loadProactiveCard({ teamId, postId: candidate.postId });

  if (Option.isNone(loaded)) return skipped("missing_conversation");

  const ledger = yield* loadCircleLedger({ teamId, nowMs });
  const early = circleLimitReason({
    ledger,
    proactiveCase: candidate._tag,
    postId: candidate.postId,
    nowMs,
  });

  if (Option.isSome(early)) return skipped("rate_limited_before_check");

  const connected = yield* connectedCirclePeerId(teamId);
  const context: ProactiveContext = {
    circle: opened.right,
    card: loaded.value.card,
    conversation: loaded.value.conversation,
    requestKey,
    nowMs,
    privacy: Option.isSome(connected),
  };
  const check = yield* runCheck(context, candidate);
  const mode = yield* proactiveMode(candidate._tag);

  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.case": candidate._tag,
    "circle_chat.proactive.verdict": check.verdict._tag,
    "circle_chat.proactive.mode": mode,
  });

  return yield* withProactiveLock(
    teamId,
    settleCheck({ context, proactiveCase: candidate._tag, check, mode }),
  );
});
