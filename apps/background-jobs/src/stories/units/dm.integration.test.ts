import type { StoryUnitFeedCursor } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { pairStoryGate } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Option } from "effect";
import { dmWindowUnitPage, dmWindowUnits } from "./dm.ts";
import {
  DM_BASE,
  DM_PAIR,
  dmMessage,
  dmMessageId,
  dmPositionOf,
  dmWindowKeyOf,
  linkDmImport,
} from "./dmTestFixtures.ts";
import { StoryUnitEligibility } from "./types.ts";
import { upsertStoryUnits } from "./upsert.ts";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const DAY = Duration.toMillis(Duration.days(1));

const keysOf = (units: ReadonlyArray<{ readonly draft: { readonly sourceKey: string } }>) =>
  Array.map(units, ({ draft }) => draft.sourceKey);

describe("dmWindowUnits", () => {
  it.effect("sessionizes a pair and counts its latest window once it grows to two messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.memberChatMessage.createMany({
        data: [
          ...Array.makeBy(6, (index) => dmMessage(index + 1, DM_BASE + index * 10 * MINUTE)),
          dmMessage(7, DM_BASE + 9 * HOUR),
        ],
      });

      const first = yield* dmWindowUnits({
        organizationId: REINTERSECT_ORG_ID,
        pairs: [
          {
            memberAId: DM_PAIR.memberBId,
            memberBId: DM_PAIR.memberAId,
            from: dmPositionOf(1, DM_BASE),
          },
        ],
        through: dmPositionOf(7, DM_BASE + 9 * HOUR),
      });

      expect(keysOf(first.units)).toStrictEqual([dmWindowKeyOf(1), dmWindowKeyOf(7)]);
      expect(first.units[0]?.draft).toMatchObject({
        kind: "dmWindow",
        sourceId: dmMessageId(1),
        gateKey: pairStoryGate(DM_PAIR.memberAId, DM_PAIR.memberBId),
        roomKey: pairStoryGate(DM_PAIR.memberAId, DM_PAIR.memberBId),
        eligibility: StoryUnitEligibility.Eligible(),
        startedAt: new Date(DM_BASE),
        lastActivityAt: new Date(DM_BASE + 50 * MINUTE),
        participantIds: [DM_PAIR.memberAId, DM_PAIR.memberBId],
      });
      expect(first.units[1]?.draft.eligibility).toStrictEqual(
        StoryUnitEligibility.Ineligible({ reason: "fewMessages" }),
      );

      yield* upsertStoryUnits(Array.map(first.units, ({ draft }) => draft));
      yield* db.memberChatMessage.createMany({ data: [dmMessage(8, DM_BASE + 10 * HOUR)] });

      const second = yield* dmWindowUnits({
        organizationId: REINTERSECT_ORG_ID,
        pairs: [{ ...DM_PAIR, from: dmPositionOf(8, DM_BASE + 10 * HOUR) }],
        through: dmPositionOf(8, DM_BASE + 10 * HOUR),
      });

      expect(keysOf(second.units)).toStrictEqual([dmWindowKeyOf(7)]);
      expect(second.superseded).toStrictEqual([]);
      expect(second.units[0]?.draft).toMatchObject({
        eligibility: StoryUnitEligibility.Eligible(),
        startedAt: new Date(DM_BASE + 9 * HOUR),
        lastActivityAt: new Date(DM_BASE + 10 * HOUR),
        participantIds: [DM_PAIR.memberAId, DM_PAIR.memberBId],
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "starts a pair with no stored window at its session start when the earliest new row is mid-session",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sessionAt = DM_BASE + DAY;
        const lastAt = sessionAt + 20 * MINUTE;

        yield* db.memberChatMessage.createMany({
          data: [
            dmMessage(1, DM_BASE),
            dmMessage(2, sessionAt),
            dmMessage(3, sessionAt + 10 * MINUTE),
            dmMessage(4, lastAt),
          ],
        });

        const fromMiddle = yield* dmWindowUnits({
          organizationId: REINTERSECT_ORG_ID,
          pairs: [{ ...DM_PAIR, from: dmPositionOf(3, sessionAt + 10 * MINUTE) }],
          through: dmPositionOf(4, lastAt),
        });
        const fromStart = yield* dmWindowUnits({
          organizationId: REINTERSECT_ORG_ID,
          pairs: [{ ...DM_PAIR, from: dmPositionOf(1, DM_BASE) }],
          through: dmPositionOf(4, lastAt),
        });

        expect(keysOf(fromMiddle.units)).toStrictEqual([dmWindowKeyOf(2)]);
        expect(keysOf(fromStart.units)).toStrictEqual([dmWindowKeyOf(1), dmWindowKeyOf(2)]);
        expect(fromMiddle.units[0]).toStrictEqual(fromStart.units[1]);
        expect(fromMiddle.units[0]?.draft.lastActivityAt).toStrictEqual(new Date(lastAt));
        expect(fromMiddle.superseded).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("dmWindowUnitPage", () => {
  it.effect(
    "pages DMs by when they arrived, so history imported after the cursor gets windows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sentAt = DM_BASE - 30 * DAY;
        const imported = Array.makeBy(3, (index) =>
          dmMessage(index + 1, sentAt + index * 10 * MINUTE),
        );
        const page = dmWindowUnitPage({
          organizationId: REINTERSECT_ORG_ID,
          after: Option.some({ at: DM_BASE, id: "" }),
          limit: 200,
        });

        yield* db.memberChatMessage.createMany({ data: imported });

        const unseen = yield* page;

        yield* linkDmImport({ messages: imported, materializedAt: DM_BASE + HOUR });

        const arrived = yield* page;

        expect(unseen.units).toStrictEqual([]);
        expect(keysOf(arrived.units)).toStrictEqual([dmWindowKeyOf(1)]);
        expect(arrived.units[0]?.draft).toMatchObject({
          eligibility: StoryUnitEligibility.Eligible(),
          startedAt: new Date(sentAt),
          lastActivityAt: new Date(sentAt + 20 * MINUTE),
        });
        expect(arrived.cursor).toStrictEqual(
          Option.some({ at: DM_BASE + HOUR, id: dmMessageId(3) }),
        );
        expect(arrived.done).toBe(true);
        expect(arrived.superseded).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "rebuilds from the window holding the earliest arrival and reports the later window it absorbs",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const olderAt = DM_BASE - 2 * DAY;
        const live = [
          dmMessage(1, olderAt),
          dmMessage(2, olderAt + 10 * MINUTE),
          dmMessage(3, DM_BASE),
          dmMessage(4, DM_BASE + 10 * MINUTE),
        ];
        const imported = [dmMessage(5, olderAt + 30 * MINUTE), dmMessage(6, DM_BASE - 2 * HOUR)];

        yield* db.memberChatMessage.createMany({ data: live });

        const first = yield* dmWindowUnitPage({
          organizationId: REINTERSECT_ORG_ID,
          after: Option.some({ at: DM_BASE - 3 * DAY, id: "" }),
          limit: 200,
        });

        yield* upsertStoryUnits(Array.map(first.units, ({ draft }) => draft));
        yield* db.memberChatMessage.createMany({ data: imported });
        yield* linkDmImport({ messages: imported, materializedAt: DM_BASE + DAY });

        const second = yield* dmWindowUnitPage({
          organizationId: REINTERSECT_ORG_ID,
          after: first.cursor,
          limit: 200,
        });

        expect(keysOf(first.units)).toStrictEqual([dmWindowKeyOf(1), dmWindowKeyOf(3)]);
        expect(keysOf(second.units)).toStrictEqual([dmWindowKeyOf(1), dmWindowKeyOf(6)]);
        expect(second.units[0]?.draft.lastActivityAt).toStrictEqual(
          new Date(olderAt + 30 * MINUTE),
        );
        expect(second.units[1]?.draft).toMatchObject({
          startedAt: new Date(DM_BASE - 2 * HOUR),
          lastActivityAt: new Date(DM_BASE + 10 * MINUTE),
        });
        expect(second.superseded).toStrictEqual([dmWindowKeyOf(3)]);
        expect(second.cursor).toStrictEqual(Option.some({ at: DM_BASE + DAY, id: dmMessageId(6) }));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("leaves history imported after the page end to the page that reaches it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const sentAt = DM_BASE - 2 * HOUR;
      const early = [dmMessage(1, sentAt), dmMessage(2, sentAt + 10 * MINUTE)];
      const late = [dmMessage(3, sentAt + 20 * MINUTE)];
      const page = (after: Option.Option<StoryUnitFeedCursor>) =>
        dmWindowUnitPage({ organizationId: REINTERSECT_ORG_ID, after, limit: 2 });

      yield* db.memberChatMessage.createMany({ data: [...early, ...late] });
      yield* linkDmImport({ messages: early, materializedAt: DM_BASE + DAY });
      yield* linkDmImport({ messages: late, materializedAt: DM_BASE + 2 * DAY });

      const emptyImport = yield* db.chatImport.create({
        data: { organizationId: REINTERSECT_ORG_ID, provider: "slack", source: "oauth" },
        select: { id: true },
      });

      yield* db.chatImportDirectMessage.create({
        data: {
          id: "slack-units-dm-empty",
          importId: emptyImport.id,
          sourceDmId: "D-units-empty",
          fromSourceUserId: DM_PAIR.memberAId,
          toSourceUserId: DM_PAIR.memberBId,
          sourceMessageId: "empty",
          plainText: "",
          reactions: [],
          createdAt: new Date(sentAt + 15 * MINUTE),
          materializedAt: new Date(DM_BASE + 2 * DAY),
        },
      });

      const first = yield* page(Option.some({ at: DM_BASE, id: "" }));

      yield* upsertStoryUnits(Array.map(first.units, ({ draft }) => draft));

      const second = yield* page(first.cursor);

      expect(keysOf(first.units)).toStrictEqual([dmWindowKeyOf(1)]);
      expect(first.units[0]?.draft.lastActivityAt).toStrictEqual(new Date(sentAt + 10 * MINUTE));
      expect(first.cursor).toStrictEqual(Option.some({ at: DM_BASE + DAY, id: dmMessageId(2) }));
      expect(keysOf(second.units)).toStrictEqual([dmWindowKeyOf(1)]);
      expect(second.units[0]?.draft.lastActivityAt).toStrictEqual(new Date(sentAt + 20 * MINUTE));
      expect(second.superseded).toStrictEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("pages live DMs by when they were sent, merged in order with imported arrivals", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const imported = [dmMessage(3, DM_BASE - DAY)];
      const page = (after: Option.Option<StoryUnitFeedCursor>) =>
        dmWindowUnitPage({ organizationId: REINTERSECT_ORG_ID, after, limit: 2 });

      yield* db.memberChatMessage.createMany({
        data: [
          dmMessage(1, DM_BASE),
          dmMessage(2, DM_BASE + 10 * MINUTE),
          ...imported,
          dmMessage(4, DM_BASE + 20 * MINUTE),
        ],
      });
      yield* linkDmImport({ messages: imported, materializedAt: DM_BASE + 15 * MINUTE });

      const first = yield* page(Option.some({ at: DM_BASE - 1, id: "" }));

      yield* upsertStoryUnits(Array.map(first.units, ({ draft }) => draft));

      const second = yield* page(first.cursor);

      yield* upsertStoryUnits(Array.map(second.units, ({ draft }) => draft));

      const third = yield* page(second.cursor);

      expect(keysOf(first.units)).toStrictEqual([dmWindowKeyOf(1)]);
      expect(first.units[0]?.draft.lastActivityAt).toStrictEqual(new Date(DM_BASE + 10 * MINUTE));
      expect(first.cursor).toStrictEqual(
        Option.some({ at: DM_BASE + 10 * MINUTE, id: dmMessageId(2) }),
      );
      expect(first.done).toBe(false);
      expect(keysOf(second.units)).toStrictEqual([dmWindowKeyOf(3), dmWindowKeyOf(1)]);
      expect(second.units[1]?.draft.lastActivityAt).toStrictEqual(new Date(DM_BASE + 20 * MINUTE));
      expect(second.cursor).toStrictEqual(
        Option.some({ at: DM_BASE + 20 * MINUTE, id: dmMessageId(4) }),
      );
      expect(second.superseded).toStrictEqual([]);
      expect(third.units).toStrictEqual([]);
      expect(third.cursor).toStrictEqual(second.cursor);
      expect(third.done).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
