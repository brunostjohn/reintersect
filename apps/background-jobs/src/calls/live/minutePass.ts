import type { CallMinuteItem, CallMinuteOutput } from "@reintersect/agent-memory/prompts";
import type { CallLiveItemKind } from "@reintersect/effect/schema/callLive";
import type { MinutePerson, MinutePresenceOptions, MinuteStoredItem } from "./minuteInputs";
import type {
  CircleMember,
  GroundedMinuteItem,
  ListenerCall,
  LiveTranscriptSegment,
  MinutePass,
} from "./types";
import {
  buildCallMinutePrompt,
  CALL_MINUTE_ITEM_TEXT_MAX_CHARS,
  CALL_MINUTE_TOPICS_MAX,
} from "@reintersect/agent-memory/prompts";
import { PrismaService } from "@reintersect/database";
import {
  CALL_LIVE_MINUTE_BUDGET_TTL,
  CALL_LIVE_MINUTE_PASSES_MAX,
  callLiveMinuteBudgetKey,
} from "@reintersect/effect/calls";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Duration, Effect, HashMap, HashSet, Match, Option, pipe, String } from "effect";
import { safeText } from "#memory/callTurns";
import { groundCoverage, quotableFinals } from "./agendaCheck";
import { readAgenda } from "./agendaStore";
import { cleanHeadline, clipAtWord } from "./headline";
import {
  heldItems,
  knownItems,
  MINUTE_PARTICIPANT_SELECT,
  MINUTE_STORED_ITEM_SELECT,
  minutePeople,
  minuteSpeakerHandles,
  openAgenda,
} from "./minuteInputs";
import { CallMinuteModel } from "./minuteModel";

export const CALL_MINUTE_WINDOW_MS = 120_000;

export const CALL_MINUTE_TIMEOUT = Duration.seconds(12);

export const CALL_MINUTE_TOPIC_MAX_CHARS = 60;

interface ItemTarget {
  readonly kind: CallLiveItemKind;
  readonly ownerParticipantId: Option.Option<string>;
  readonly addresseeMemberId: Option.Option<string>;
  readonly addresseePersonId: Option.Option<string>;
  readonly addresseeParticipantId: Option.Option<string>;
}

const unowned = (kind: CallLiveItemKind): ItemTarget => ({
  kind,
  ownerParticipantId: Option.none(),
  addresseeMemberId: Option.none(),
  addresseePersonId: Option.none(),
  addresseeParticipantId: Option.none(),
});

const ownedAction = (participantId: string): ItemTarget => ({
  ...unowned("action"),
  ownerParticipantId: Option.some(participantId),
});

const addressedNote = (memberId: string): ItemTarget => ({
  ...unowned("note"),
  addresseeMemberId: Option.some(memberId),
});

const askedOnCall = ({ externalPersonId, participantId }: MinutePerson): ItemTarget => ({
  ...unowned("ask"),
  addresseePersonId: Option.flatMap(participantId, () => externalPersonId),
  addresseeParticipantId: participantId,
});

const personKey = ({ ownerParticipantId, addresseeMemberId, addresseePersonId }: ItemTarget) =>
  pipe(
    ownerParticipantId,
    Option.orElse(() => addresseeMemberId),
    Option.orElse(() => addresseePersonId),
    Option.getOrElse(() => "none"),
  );

const noteFor = (person: MinutePerson) =>
  pipe(
    person.participantId,
    Option.filter(() => person.status === "here"),
    Option.map(ownedAction),
    Option.orElse(() => Option.map(person.memberId, addressedNote)),
    Option.filter(() => !person.guest),
  );

const collapse = (text: string) => safeText(text).replaceAll(/\s+/g, " ");

const itemText = (text: string) =>
  Option.liftPredicate(
    clipAtWord(collapse(text), CALL_MINUTE_ITEM_TEXT_MAX_CHARS),
    String.isNonEmpty,
  );

export interface GroundMinuteOutputOptions {
  readonly callId: string;
  readonly output: CallMinuteOutput;
  readonly finals: ReadonlyArray<LiveTranscriptSegment>;
  readonly people: ReadonlyArray<MinutePerson>;
  readonly agenda: HashMap.HashMap<string, string>;
  readonly stored: ReadonlyArray<MinuteStoredItem>;
  readonly names: ReadonlyArray<string>;
}

export const groundMinuteOutput = ({
  callId,
  output,
  finals,
  people,
  agenda,
  stored,
  names,
}: GroundMinuteOutputOptions) => {
  const lines = HashMap.fromIterable(Array.map(finals, (line) => [line.seq, line] as const));
  const handles = HashMap.fromIterable(
    Array.map(people, (person) => [person.handle.toLowerCase(), person] as const),
  );
  const guests = HashSet.fromIterable(
    Array.filterMap(people, ({ guest, participantId }) =>
      Option.filter(participantId, () => guest),
    ),
  );
  const held = heldItems({ stored, people });

  const personOf = (handle: string | null) =>
    pipe(
      Option.fromNullable(handle),
      Option.flatMap((found) => HashMap.get(handles, found.trim().toLowerCase())),
    );

  const targetOf = ({ kind, owner, addressee }: CallMinuteItem) =>
    Match.value(kind).pipe(
      Match.when("note", () => Option.flatMap(personOf(addressee), noteFor)),
      Match.when("action", () =>
        pipe(
          personOf(owner),
          Option.flatMap(({ participantId }) => participantId),
          Option.match({ onNone: () => unowned("action"), onSome: ownedAction }),
          Option.some,
        ),
      ),
      Match.when("ask", () =>
        pipe(
          personOf(addressee),
          Option.match({ onNone: () => unowned("ask"), onSome: askedOnCall }),
          Option.some,
        ),
      ),
      Match.orElse((other) => Option.some(unowned(other))),
    );

  const items = pipe(
    output.items,
    Array.filterMap((item) =>
      Option.all({
        line: HashMap.get(lines, item.cite),
        text: itemText(item.text),
        target: targetOf(item),
      }),
    ),
    Array.map(
      ({ line, text, target }): GroundedMinuteItem => ({
        id: `${callId}_${target.kind}_${line.seq}_${personKey(target)}`,
        kind: target.kind,
        text,
        quote: safeText(line.text),
        seq: line.seq,
        atMs: line.startMs,
        transcriptVersion: line.transcriptVersion,
        speakerParticipantId: line.participantId,
        ownerParticipantId: target.ownerParticipantId,
        addresseeMemberId: target.addresseeMemberId,
        addresseePersonId: target.addresseePersonId,
        addresseeParticipantId: target.addresseeParticipantId,
      }),
    ),
    Array.filter(
      ({ kind, speakerParticipantId }) =>
        kind !== "note" || !HashSet.has(guests, speakerParticipantId),
    ),
    Array.filter((item) => !held(item)),
    Array.dedupeWith((left, right) => left.id === right.id),
  );
  const topics = pipe(
    output.topics,
    Array.map((topic) => clipAtWord(collapse(topic), CALL_MINUTE_TOPIC_MAX_CHARS)),
    Array.filter(String.isNonEmpty),
    Array.dedupeWith((left, right) => left.toLowerCase() === right.toLowerCase()),
    Array.take(CALL_MINUTE_TOPICS_MAX),
  );

  return {
    headline: pipe(
      Option.fromNullable(output.headline),
      Option.flatMap((text) => cleanHeadline({ text, names })),
    ),
    topics,
    items,
    covered: groundCoverage({ covered: output.covered, handles: agenda, finals }),
  } satisfies MinutePass;
};

const spendMinutePass = Effect.fn("calls.live.minutePass.spend")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const key = callLiveMinuteBudgetKey(callId);
  const seconds = Math.ceil(Duration.toSeconds(CALL_LIVE_MINUTE_BUDGET_TTL));
  const connection = redis.getConnection;

  const spent = yield* Effect.tryPromise({
    try: async () => {
      const count = await connection.incr(key);

      await connection.expire(key, seconds);

      return count;
    },
    catch: (error) =>
      new RedisError({
        cause: new RedisGenericCause({ message: "Redis operation failed", originalError: error }),
      }),
  });

  return spent <= CALL_LIVE_MINUTE_PASSES_MAX;
});

export interface RunMinutePassOptions extends MinutePresenceOptions {
  readonly call: ListenerCall;
  readonly segments: ReadonlyArray<LiveTranscriptSegment>;
  readonly roster: ReadonlyArray<CircleMember>;
  readonly previousHeadline: Option.Option<string>;
}

export const runMinutePass = Effect.fn("calls.live.minutePass")(
  function* ({ call, segments, roster, previousHeadline, ...presence }: RunMinutePassOptions) {
    const db = yield* PrismaService;
    const model = yield* CallMinuteModel;

    const spoken = Array.filter(quotableFinals(segments), ({ text }) => safeText(text) !== "");

    if (!Array.isNonEmptyReadonlyArray(spoken)) return Option.none<MinutePass>();
    if (!(yield* spendMinutePass(call.callId))) return Option.none<MinutePass>();

    const [participants, agenda, stored] = yield* Effect.all(
      [
        db.callParticipant.findMany({
          where: { callId: call.callId },
          select: MINUTE_PARTICIPANT_SELECT,
        }),
        readAgenda(call.callId),
        db.callLiveItem.findMany({
          where: { callId: call.callId },
          orderBy: [{ atMs: "asc" }, { id: "asc" }],
          select: MINUTE_STORED_ITEM_SELECT,
        }),
      ],
      { concurrency: "unbounded" },
    );
    const people = minutePeople({ participants, finals: spoken, roster, ...presence });
    const speakers = minuteSpeakerHandles({ participants, finals: spoken });
    const lines = Array.filterMap(spoken, (line) =>
      Option.map(HashMap.get(speakers, line.participantId), (speaker) => ({ line, speaker })),
    );
    const open = openAgenda(agenda);
    const output = yield* model
      .generate({
        call,
        prompt: buildCallMinutePrompt({
          lines: Array.map(lines, ({ line, speaker }) => ({
            seq: line.seq,
            speaker,
            text: safeText(line.text),
          })),
          people: Array.map(people, ({ handle, name, status, guest }) => ({
            handle,
            name,
            status,
            guest,
          })),
          agenda: Array.map(open, ({ handle, item }) => ({ id: handle, text: item.text })),
          known: knownItems({ items: stored, people, participants, speakers }),
          previousHeadline: Option.getOrNull(previousHeadline),
        }),
      })
      .pipe(Effect.timeout(CALL_MINUTE_TIMEOUT));
    const pass = groundMinuteOutput({
      callId: call.callId,
      output,
      finals: Array.map(lines, ({ line }) => line),
      people,
      agenda: HashMap.fromIterable(
        Array.map(open, ({ handle, item }) => [handle, item.id] as const),
      ),
      stored,
      names: [
        ...pipe(
          roster,
          Array.filter(({ inCircle }) => inCircle),
          Array.map(({ firstName }) => firstName),
        ),
        ...Array.map(lines, ({ line }) => line.name),
      ],
    });

    yield* Effect.annotateCurrentSpan({
      "call.id": call.callId,
      "call.minute.items_heard": output.items.length,
      "call.minute.items_kept": pass.items.length,
      "call.minute.covered_kept": pass.covered.length,
      "call.minute.topics": pass.topics.length,
    });

    return Option.some<MinutePass>(pass);
  },
  (effect, { call }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Skipped a live minute pass", { callId: call.callId, cause }).pipe(
          Effect.as(Option.none<MinutePass>()),
        ),
      ),
    ),
);
