import type { CallLive } from "@reintersect/effect/schema";
import type { Paid } from "#middleware/index";
import {
  callLiveAgendaKey,
  callLiveEchoesKey,
  callLiveHeadlineKey,
  callLiveMomentsKey,
  callLiveSpeakersKey,
  callLiveStateKey,
  callLiveTopicsKey,
  loadCallForMember,
  readCallLiveItems,
  readDoIts,
} from "@reintersect/effect/calls";
import {
  CallAgendaWire,
  CallEchoWire,
  CallHeadlineWire,
  CallListenerWire,
  CallMomentWire,
  CallSpeakerWire,
  CallTopicsWire,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Option, Schema } from "effect";
import { callsLiveEnabled } from "#callsLiveFlag";

const LISTENER_DOWN: CallLive = {
  listener: "down",
  offRecordSince: null,
  echoes: [],
  headline: null,
  moments: [],
  agenda: null,
  doIts: [],
  items: [],
  topics: null,
  voices: [],
  speakers: [],
};

const StoredListenerSchema = Schema.parseJson(CallListenerWire);

const StoredEchoesSchema = Schema.parseJson(Schema.Array(CallEchoWire));

const StoredHeadlineSchema = Schema.parseJson(Schema.NullOr(CallHeadlineWire));

const StoredMomentsSchema = Schema.parseJson(Schema.Array(CallMomentWire));

const StoredAgendaSchema = Schema.parseJson(Schema.NullOr(CallAgendaWire));

const StoredTopicsSchema = Schema.parseJson(Schema.NullOr(CallTopicsWire));

const StoredSpeakersSchema = Schema.parseJson(Schema.Array(CallSpeakerWire));

type CallLiveAuth = Pick<Paid, "member" | "org" | "user">;

interface DecodeStoredOptions<A> {
  readonly fallback: A;
  readonly schema: Schema.Schema<A, string>;
  readonly stored: string | null;
}

const decodeStored = <A>({ fallback, schema, stored }: DecodeStoredOptions<A>) =>
  Option.match(Option.fromNullable(stored), {
    onNone: () => Effect.succeed(fallback),
    onSome: (json) =>
      Schema.decodeUnknown(schema)(json).pipe(
        Effect.catchTag("ParseError", (error) =>
          Effect.logWarning("Could not read the stored live call state", error).pipe(
            Effect.as(fallback),
          ),
        ),
      ),
  });

export interface CallLiveForOptions {
  readonly auth: CallLiveAuth;
  readonly callId: string;
}

export const callLiveFor = Effect.fn("calls.live")(function* ({
  auth,
  callId,
}: CallLiveForOptions) {
  const redis = yield* RedisClientService;

  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });
  const enabled = yield* callsLiveEnabled({ org: auth.org, user: auth.user });

  if (call.status !== "live") return LISTENER_DOWN;

  const offRecordSince = call.offRecordSince?.getTime() ?? null;

  if (!enabled) return { ...LISTENER_DOWN, offRecordSince };

  const [state, echoes, headline, moments, agenda, doIts, items, topics, speakers] =
    yield* Effect.all(
      [
        redis.get(callLiveStateKey(call.id)),
        redis.get(callLiveEchoesKey(call.id)),
        redis.get(callLiveHeadlineKey(call.id)),
        redis.get(callLiveMomentsKey(call.id)),
        redis.get(callLiveAgendaKey(call.id)),
        readDoIts(call.id),
        readCallLiveItems(call.id),
        redis.get(callLiveTopicsKey(call.id)),
        redis.get(callLiveSpeakersKey(call.id)),
      ],
      { concurrency: 9 },
    );
  const listener = yield* decodeStored({
    fallback: { state: "down" as const },
    schema: StoredListenerSchema,
    stored: state,
  });

  return {
    listener: listener.state,
    offRecordSince,
    echoes: yield* decodeStored({ fallback: [], schema: StoredEchoesSchema, stored: echoes }),
    headline: yield* decodeStored({
      fallback: null,
      schema: StoredHeadlineSchema,
      stored: headline,
    }),
    moments: yield* decodeStored({ fallback: [], schema: StoredMomentsSchema, stored: moments }),
    agenda: yield* decodeStored({ fallback: null, schema: StoredAgendaSchema, stored: agenda }),
    doIts,
    items,
    topics: yield* decodeStored({ fallback: null, schema: StoredTopicsSchema, stored: topics }),
    voices: listener.voices ?? [],
    speakers: yield* decodeStored({ fallback: [], schema: StoredSpeakersSchema, stored: speakers }),
    ...(listener.evalCapture === true ? { evalCapture: true } : {}),
  } satisfies CallLive;
});
