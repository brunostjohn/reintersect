import type { CallEchoWire } from "@reintersect/effect/schema/callLive";
import type { GroundedMinuteItem, LiveTranscriptSegment, OnLiveMinuteOptions } from "./types";
import {
  CALL_LIVE_REQUEST_THROTTLE_TTL,
  callLiveRequestThrottleKey,
} from "@reintersect/effect/calls";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Effect, HashSet, Option, Order, pipe, String } from "effect";
import { keepShownEcho, listEchoes } from "./echoStore";
import { spokenFirstName } from "./moments";

const TASK_PUNCTUATION = /[^\p{L}\p{N}]+/gu;

const taskWords = (task: string) => String.trim(task.toLowerCase().replace(TASK_PUNCTUATION, " "));

export interface HeardAsk {
  readonly item: GroundedMinuteItem;
  readonly line: LiveTranscriptSegment;
}

const bySeq = Order.mapInput(Order.number, ({ item }: HeardAsk) => item.seq);

export interface NewestAskOptions {
  readonly items: ReadonlyArray<GroundedMinuteItem>;
  readonly segments: ReadonlyArray<LiveTranscriptSegment>;
  readonly echoes: ReadonlyArray<CallEchoWire>;
}

export const newestAsk = ({ items, segments, echoes }: NewestAskOptions) => {
  const echoed = HashSet.fromIterable(Array.map(echoes, ({ id }) => id));
  const offered = HashSet.fromIterable(
    Array.filterMap(echoes, ({ kind, text }) =>
      Option.liftPredicate(taskWords(text), () => kind === "request"),
    ),
  );

  return pipe(
    items,
    Array.filter(
      ({ id, kind, text, addresseePersonId }) =>
        kind === "ask" &&
        Option.isNone(addresseePersonId) &&
        !HashSet.has(echoed, id) &&
        !HashSet.has(offered, taskWords(text)),
    ),
    Array.filterMap((item) =>
      Option.map(
        Array.findFirst(segments, ({ seq }) => seq === item.seq),
        (line): HeardAsk => ({ item, line }),
      ),
    ),
    Array.sort(bySeq),
    Array.last,
  );
};

export interface RequestEchoOptions extends HeardAsk {
  readonly call: OnLiveMinuteOptions["call"];
  readonly observedAt: Date;
}

export const requestEcho = ({ call, item, line, observedAt }: RequestEchoOptions) =>
  ({
    id: item.id,
    kind: "request",
    text: item.text,
    quote: item.quote === "" ? null : item.quote,
    permalink: getCallRecapPermalink({
      origin: appUrl,
      callId: call.callId,
      postId: call.postId,
      teamSlug: call.teamSlug,
      segment: item.seq,
    }),
    observedAt,
    sourceLabel: `${spokenFirstName(line.name)} asked`,
    memberId: null,
    action: "doIt",
    atMs: item.atMs,
  }) satisfies CallEchoWire;

export interface RequestMinuteOptions extends OnLiveMinuteOptions {
  readonly appending: Effect.Semaphore;
}

export const requestMinute = Effect.fn("calls.live.requests.minute")(function* (
  options: RequestMinuteOptions,
) {
  const redis = yield* RedisClientService;

  const { appending, call, nowMs, pass, segments } = options;

  if (Option.isNone(pass)) return Option.none<CallEchoWire>();

  const echoes = yield* listEchoes(call.callId);
  const ask = newestAsk({ items: pass.value.items, segments, echoes });

  if (Option.isNone(ask)) return Option.none<CallEchoWire>();

  const claimed = yield* redis.setIfAbsent(
    callLiveRequestThrottleKey(call.callId),
    "1",
    CALL_LIVE_REQUEST_THROTTLE_TTL,
  );

  if (!claimed) return Option.none<CallEchoWire>();

  const wallMs = yield* Clock.currentTimeMillis;
  const echo = requestEcho({
    ...ask.value,
    call,
    observedAt: new Date(wallMs - (nowMs - ask.value.item.atMs)),
  });

  yield* keepShownEcho({ call, echo, appending });

  return Option.some(echo);
});
