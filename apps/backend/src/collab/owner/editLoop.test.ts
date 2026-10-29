import type { HumanChange } from "./attribution";
import type { OwnedStoryContext } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, privateSection, text } from "@reintersect/story-doc/testing";
import { Array, Clock, Duration, Effect, HashMap, Option, Ref, TestClock } from "effect";
import { FlushBlockOrigin } from "#collab/types";
import { indexBlocks } from "./blockIndex";
import { editSessionLoop, recordStoryEditors, takeClosedEditSessions } from "./editLoop";
import { trackHumanChanges } from "./editSessions";
import { StoryEditSink } from "./editSink";
import { makeMemoryEditSink, passContext } from "./lifecycleFixtures";
import { withSessionStep } from "./sessionLedger";
import { CORE, docOf, P3, PUBLIC, roomOf, SECTION, storyOf, TEAM } from "./testFixtures";

const ROOM = roomOf(PUBLIC);

const TYPED = docOf(paragraph("p1", text("Public plan, typed")), SECTION, P3);

const GATED = docOf(
  privateSection({ blockId: "s9", gate: TEAM }, paragraph("p1", text("Public plan, typed"))),
  SECTION,
  P3,
);

const GATED_EDITED = docOf(
  privateSection({ blockId: "s9", gate: TEAM }, paragraph("p1", text("Private plan, edited"))),
  SECTION,
  P3,
);

const changeOf = (before: typeof CORE, after: typeof CORE): HumanChange => ({
  blockId: "p1",
  kind: "updated",
  fromScratch: false,
  before: HashMap.get(indexBlocks(before), "p1"),
  after: HashMap.get(indexBlocks(after), "p1"),
  sources: [{ room: ROOM, sigHash: PUBLIC.sigHash }],
});

const editP1 = (context: OwnedStoryContext, change = changeOf(CORE, TYPED)) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;

    yield* Ref.update(context.ledger, (ledger) =>
      withSessionStep(
        ledger,
        trackHumanChanges({
          sessions: ledger.sessions,
          changes: [change],
          window: ledger.editors,
          now,
        }),
      ),
    );
  });

const aliceTouched = (blockIds: ReadonlyArray<string>) => ({
  storyId: "story1",
  room: ROOM,
  memberId: "alice",
  blockIds,
  at: 0,
});

const settle = (duration: Duration.DurationInput) =>
  TestClock.adjust(duration).pipe(Effect.zipRight(Effect.yieldNow()));

describe("edit session loop", () => {
  it.scoped("records a session once its block has been idle for 10 seconds", () =>
    Effect.gen(function* () {
      const sink = yield* makeMemoryEditSink;
      const context = yield* passContext(storyOf(CORE), []);

      yield* recordStoryEditors(context, aliceTouched(["p1"]));
      yield* editP1(context);
      yield* Effect.fork(
        editSessionLoop(context).pipe(Effect.provideService(StoryEditSink, sink.service)),
      );
      yield* settle(Duration.seconds(9));

      expect(yield* Ref.get(sink.recorded)).toEqual([]);

      yield* settle(Duration.seconds(1));

      const recorded = yield* Ref.get(sink.recorded);

      expect(
        Array.map(recorded, ({ blockId, memberIds, attribution, sigHash, region }) => ({
          blockId,
          memberIds,
          attribution,
          sigHash,
          region,
        })),
      ).toEqual([
        {
          blockId: "p1",
          memberIds: ["alice"],
          attribution: "exact",
          sigHash: PUBLIC.sigHash,
          region: "body",
        },
      ]);
      expect(HashMap.isEmpty((yield* Ref.get(context.ledger)).sessions)).toBe(true);
    }),
  );

  it.scoped("fills an open session from a late attribution message and buffers its editors", () =>
    Effect.gen(function* () {
      const context = yield* passContext(storyOf(CORE), []);

      yield* editP1(context);

      const before = yield* Ref.get(context.ledger);

      yield* recordStoryEditors(context, aliceTouched(["p1"]));

      const after = yield* Ref.get(context.ledger);

      expect(before.buffer.blockOrigins).toEqual([]);
      expect(after.buffer.blockOrigins).toEqual([
        FlushBlockOrigin.Editors({ blockId: "p1", memberIds: ["alice"], createdByMemberId: null }),
      ]);
      expect(after.buffer.memberIds).toEqual(["alice"]);
      expect(after.buffer.lastMemberEdit).toEqual(
        Option.some({ memberId: "alice", at: new Date(0) }),
      );
      expect(Option.flatMap(HashMap.get(after.sessions, "p1"), ({ editors }) => editors)).toEqual(
        Option.some({ memberIds: ["alice"], attribution: "exact" }),
      );
    }),
  );

  it.scoped("keeps an edit inside a private section off the story's last-edited stamp", () =>
    Effect.gen(function* () {
      const context = yield* passContext(storyOf(CORE), []);

      yield* recordStoryEditors(context, aliceTouched(["p1"]));
      yield* editP1(context, changeOf(GATED, GATED_EDITED));

      const ledger = yield* Ref.get(context.ledger);

      expect(ledger.buffer.memberIds).toEqual(["alice"]);
      expect(ledger.buffer.lastMemberEdit).toEqual(Option.none());
    }),
  );

  it.scoped("closes every session at seal, including one an earlier gate change closed", () =>
    Effect.gen(function* () {
      const context = yield* passContext(storyOf(CORE), []);

      yield* editP1(context);
      yield* editP1(context, changeOf(TYPED, GATED));

      const closed = yield* takeClosedEditSessions(context, { all: true });
      const ledger = yield* Ref.get(context.ledger);

      expect(Array.map(closed, ({ gate }) => gate)).toEqual([null, TEAM]);
      expect(HashMap.isEmpty(ledger.sessions)).toBe(true);
      expect(ledger.closedSessions).toEqual([]);
    }),
  );
});
