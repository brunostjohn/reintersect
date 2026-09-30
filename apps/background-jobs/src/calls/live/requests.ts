import type { CallEchoWire } from "@reintersect/effect/schema";
import type { CallMoment, LiveTranscriptSegment, OnLiveMinuteOptions } from "./types";
import { buildCallRequestPrompt, parseCallRequestTask } from "@reintersect/agent-memory/prompts";
import {
  CALL_LIVE_GESTURE_TTL,
  CALL_LIVE_REQUEST_THROTTLE_TTL,
  callLiveRequestChecksKey,
  callLiveRequestThrottleKey,
} from "@reintersect/effect/calls";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, HashSet, Option, pipe, Schema, String } from "effect";
import { safeText } from "#memory/callTurns";
import {
  LIVE_MINUTE,
  LIVE_MODEL_TIMEOUT,
  REQUEST_CHECKS_MAX,
  REQUEST_CONTEXT_MS,
} from "./constants";
import { echoIdFor } from "./echoCopy";
import { keepShownEcho, listEchoes } from "./echoStore";
import { CallHeadlineModel } from "./headlineModel";
import { spokenFirstName } from "./moments";

const MINUTE_MS = Duration.toMillis(LIVE_MINUTE);

const CheckCount = Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative());

const decodeCheckCount = Schema.decodeUnknownOption(CheckCount);

const TASK_PUNCTUATION = /[^\p{L}\p{N}]+/gu;

const taskWords = (task: string) => String.trim(task.toLowerCase().replace(TASK_PUNCTUATION, " "));

export const requestEchoId = (callId: string, moment: CallMoment) =>
  echoIdFor({ callId, kind: "request", sourceId: moment.id });

export interface LatestRequestOptions {
  readonly moments: ReadonlyArray<CallMoment>;
  readonly nowMs: number;
}

export const latestRequest = ({ moments, nowMs }: LatestRequestOptions) =>
  pipe(
    moments,
    Array.filter(({ atMs, kind }) => kind === "request" && atMs >= nowMs - MINUTE_MS),
    Array.last,
  );

export interface RequestContextOptions {
  readonly moment: CallMoment;
  readonly segments: ReadonlyArray<LiveTranscriptSegment>;
}

export const requestContext = ({ moment, segments }: RequestContextOptions) =>
  pipe(
    segments,
    Array.filter(
      ({ final, endMs, seq }) =>
        final && endMs >= moment.atMs - REQUEST_CONTEXT_MS && seq !== moment.seq,
    ),
    Array.map(({ text }) => safeText(text)),
    Array.filter(String.isNonEmpty),
  );

export interface RequestEchoOptions {
  readonly call: OnLiveMinuteOptions["call"];
  readonly moment: CallMoment;
  readonly observedAt: Date;
  readonly task: string;
}

export const requestEcho = ({ call, moment, observedAt, task }: RequestEchoOptions) => {
  const quote = safeText(moment.text);

  return {
    id: requestEchoId(call.callId, moment),
    kind: "request",
    text: task,
    quote: quote === "" ? null : quote,
    permalink: getCallRecapPermalink({
      origin: appUrl,
      callId: call.callId,
      postId: call.postId,
      teamSlug: call.teamSlug,
      segment: moment.seq,
    }),
    observedAt,
    sourceLabel: `${spokenFirstName(moment.name)} asked`,
    memberId: null,
    action: "doIt",
    atMs: moment.atMs,
  } satisfies CallEchoWire;
};

const spendRequestCheck = Effect.fn("calls.live.requests.spendCheck")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const key = callLiveRequestChecksKey(callId);
  const spent = pipe(
    Option.fromNullable(yield* redis.get(key)),
    Option.flatMap(decodeCheckCount),
    Option.getOrElse(() => 0),
  );

  if (spent >= REQUEST_CHECKS_MAX) return false;

  yield* redis.set(key, `${spent + 1}`, { expire: CALL_LIVE_GESTURE_TTL });

  return true;
});

export interface RequestMinuteOptions extends OnLiveMinuteOptions {
  readonly appending: Effect.Semaphore;
}

export const requestMinute = Effect.fn("calls.live.requests.minute")(function* (
  options: RequestMinuteOptions,
) {
  const redis = yield* RedisClientService;
  const model = yield* CallHeadlineModel;

  const { appending, call, nowMs } = options;
  const request = latestRequest(options);

  if (Option.isNone(request)) return Option.none<CallEchoWire>();

  const moment = request.value;
  const echoes = yield* listEchoes(call.callId);
  const echoed = HashSet.fromIterable(Array.map(echoes, ({ id }) => id));

  if (HashSet.has(echoed, requestEchoId(call.callId, moment))) return Option.none<CallEchoWire>();
  if (yield* redis.has(callLiveRequestThrottleKey(call.callId))) {
    return Option.none<CallEchoWire>();
  }
  if (!(yield* spendRequestCheck(call.callId))) return Option.none<CallEchoWire>();

  const reply = yield* model
    .generate(
      buildCallRequestPrompt({
        request: safeText(moment.text),
        lines: requestContext({ moment, segments: options.segments }),
      }),
    )
    .pipe(Effect.timeout(LIVE_MODEL_TIMEOUT));
  const task = Option.filter(
    parseCallRequestTask(reply),
    (found) =>
      !Array.some(
        echoes,
        ({ kind, text }) => kind === "request" && taskWords(text) === taskWords(found),
      ),
  );

  if (Option.isNone(task)) return Option.none<CallEchoWire>();

  const claimed = yield* redis.setIfAbsent(
    callLiveRequestThrottleKey(call.callId),
    "1",
    CALL_LIVE_REQUEST_THROTTLE_TTL,
  );

  if (!claimed) return Option.none<CallEchoWire>();

  const wallMs = yield* Clock.currentTimeMillis;
  const echo = requestEcho({
    call,
    moment,
    observedAt: new Date(wallMs - (nowMs - moment.atMs)),
    task: task.value,
  });

  yield* keepShownEcho({ call, echo, appending });

  return Option.some(echo);
});
