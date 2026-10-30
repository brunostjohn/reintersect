import type { Placement } from "@reintersect/chat-structuring/rules";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { BackfillBatch, BackfillPlacer } from "#evals/structuring/backfill/types";
import { describe, expect, it } from "@effect/vitest";
import { newConversationRef, SMALLTALK } from "@reintersect/chat-structuring/contract";
import { corpusById } from "@reintersect/chat-structuring/corpus";
import { chatMessagesAt } from "@reintersect/chat-structuring/script";
import { Array, Duration, Effect, Option, Ref } from "effect";
import { STREAM_WINDOW } from "#circleChat/constants";
import { backfillWeeks, oldestFirst } from "#evals/structuring/backfill/batches";
import { replayScript } from "#evals/structuring/backfill/replay";

const RUN_TO_DONE = Option.getOrThrow(corpusById("run-to-done"));

const WEEK_GAP_MS = Duration.toMillis(Duration.days(8));

const FIRST_NEWER_INDEX = 4;

const historyIds = (script: ChatScript) =>
  Array.map(
    Array.sort(chatMessagesAt(script, Number.POSITIVE_INFINITY), oldestFirst),
    ({ id }) => id,
  );

const twoWeeks = (script: ChatScript): ChatScript => {
  const cut = Array.unsafeGet(
    Array.sort(chatMessagesAt(script, Number.POSITIVE_INFINITY), oldestFirst),
    FIRST_NEWER_INDEX,
  );
  const cutAtMs = Date.parse(cut.createdAt) - Date.parse(script.startAt);

  return {
    ...script,
    events: Array.map(script.events, (event) =>
      event.atMs >= cutAtMs ? { ...event, atMs: event.atMs + WEEK_GAP_MS } : event,
    ),
  };
};

const placement = (messageId: string, conversation: string, confidence: number): Placement => ({
  messageId,
  conversation,
  confidence,
  provisional: confidence < 0.7,
  pinned: false,
  overridable: false,
  source: "test",
  batch: Option.none(),
});

type Answer = (id: string, index: number) => Option.Option<Placement>;

const recordingPlacer =
  (seen: Ref.Ref<ReadonlyArray<BackfillBatch>>, answer: Answer): BackfillPlacer<never, never> =>
  (batch) => {
    const placements = Array.getSomes(
      Array.map(batch.request.targets, ({ id }, index) => answer(id, index)),
    );

    return Ref.update(seen, Array.append(batch)).pipe(
      Effect.as({
        result: {
          placements,
          escalated: Array.filterMap(placements, ({ messageId, provisional }) =>
            Option.liftPredicate(messageId, () => provisional),
          ),
        },
        failedIds: [],
        newConversations: [],
      }),
    );
  };

const NEW_TOPIC = newConversationRef("N1");

const confident: Answer = (id) => Option.some(placement(id, NEW_TOPIC, 0.9));

const unplaced: Answer = () => Option.none();

const targetIdsOf = (batches: ReadonlyArray<BackfillBatch>, pass: BackfillBatch["pass"]) =>
  Array.map(
    Array.filter(batches, (batch) => batch.pass === pass),
    ({ request }) => Array.map(request.targets, ({ id }) => id),
  );

const replay = (script: ChatScript, batch: number, answer: Answer) =>
  Effect.gen(function* () {
    const seen = yield* Ref.make<ReadonlyArray<BackfillBatch>>([]);

    const result = yield* replayScript({
      script,
      retrieve: () => [],
      batch,
      streamWindow: STREAM_WINDOW,
      place: recordingPlacer(seen, answer),
    });

    return { result, batches: yield* Ref.get(seen) };
  });

describe("backfill batching", () => {
  it("counts weeks back from the newest message and caps them at the 90-day window", () => {
    const anchorAtMs = Date.parse("2026-10-20T00:00:00.000Z");
    const day = Duration.toMillis(Duration.days(1));

    expect(backfillWeeks({ anchorAtMs, oldestAtMs: anchorAtMs })).toBe(1);
    expect(backfillWeeks({ anchorAtMs, oldestAtMs: anchorAtMs - 6 * day })).toBe(1);
    expect(backfillWeeks({ anchorAtMs, oldestAtMs: anchorAtMs - 7 * day })).toBe(2);
    expect(backfillWeeks({ anchorAtMs, oldestAtMs: anchorAtMs - 400 * day })).toBe(13);
  });

  it.effect("places a single week oldest first in fixed batches of N", () =>
    Effect.gen(function* () {
      const ids = historyIds(RUN_TO_DONE);

      const ten = yield* replay(RUN_TO_DONE, 10, confident);
      const twentyFive = yield* replay(RUN_TO_DONE, 25, confident);

      expect(targetIdsOf(ten.batches, "place")).toEqual(Array.chunksOf(ids, 10));
      expect(targetIdsOf(twentyFive.batches, "place")).toEqual(Array.chunksOf(ids, 25));
      expect(targetIdsOf(ten.batches, "recheck")).toEqual([]);
      expect(
        Array.every(
          ten.batches,
          ({ request }) => !Array.isNonEmptyReadonlyArray(request.lookahead),
        ),
      ).toBe(true);
    }),
  );

  it.effect(
    "walks the newest week first and pulls an older week's parent into its reply's batch",
    () =>
      Effect.gen(function* () {
        const script = twoWeeks(RUN_TO_DONE);
        const ids = historyIds(script);
        const [older, newer] = Array.splitAt(ids, FIRST_NEWER_INDEX);

        const { batches } = yield* replay(script, 10, confident);
        const placed = targetIdsOf(batches, "place");

        expect(older).toContain("r03");
        expect(Array.head(newer)).toEqual(Option.some("r05"));
        expect(Array.head(placed)).toEqual(Option.some(["r03", ...Array.take(newer, 10)]));
        expect(Array.flatten(Array.take(placed, placed.length - 1))).toEqual(["r03", ...newer]);
        expect(Array.last(placed)).toEqual(Option.some(Array.filter(older, (id) => id !== "r03")));
      }),
  );

  it.effect(
    "rechecks unplaced and small-talk unsettled messages, not ones filed in a conversation",
    () =>
      Effect.gen(function* () {
        const ids = historyIds(RUN_TO_DONE);
        const answer: Answer = (id, index) =>
          Array.get(
            [
              Option.none(),
              Option.some(placement(id, SMALLTALK, 0.5)),
              Option.some(placement(id, NEW_TOPIC, 0.5)),
              Option.some(placement(id, NEW_TOPIC, 0.9)),
            ],
            index % 4,
          ).pipe(Option.flatten);

        const { batches } = yield* replay(RUN_TO_DONE, 10, answer);
        const rechecks = Array.filter(batches, ({ pass }) => pass === "recheck");
        const first = Array.unsafeGet(rechecks, 0);

        expect(Array.map(first.request.targets, ({ id }) => id)).toEqual(
          Array.filter(Array.take(ids, 10), (_, index) => index % 4 < 2),
        );
        expect(Array.map(first.request.lookahead, ({ id }) => id)).toEqual(
          Array.take(Array.drop(ids, 10), 20),
        );
      }),
  );

  it.effect("caps a recheck at N even when parents make the place batch larger", () =>
    Effect.gen(function* () {
      const script = twoWeeks(RUN_TO_DONE);

      const { batches } = yield* replay(script, 10, unplaced);
      const [place, recheck] = batches;

      expect(place?.request.targets.length).toBe(11);
      expect(recheck?.pass).toBe("recheck");
      expect(Array.map(recheck?.request.targets ?? [], ({ id }) => id)).toEqual(
        Array.take(
          Array.map(place?.request.targets ?? [], ({ id }) => id),
          10,
        ),
      );
    }),
  );
});
