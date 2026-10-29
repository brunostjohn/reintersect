import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { pairStoryGate } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { dmPairOf } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Option } from "effect";
import { dmWindowUnits } from "./dm.ts";
import { StoryUnitEligibility } from "./types.ts";
import { upsertStoryUnits } from "./upsert.ts";

const PAIR = dmPairOf(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID);

const BASE = Date.parse("2030-01-07T09:00:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const SAID =
  "Can we move the pricing review to Thursday so finance can bring the usage numbers along";

const messageId = (index: number) => `units-dm-${String(index).padStart(2, "0")}`;

const message = (index: number, atMs: number) => ({
  id: messageId(index),
  fromMemberId: index % 2 === 0 ? PAIR.memberAId : PAIR.memberBId,
  toMemberId: index % 2 === 0 ? PAIR.memberBId : PAIR.memberAId,
  content: textDocument(SAID),
  createdAt: new Date(atMs),
});

const keyOf = (index: number) => `dm:${PAIR.memberAId}:${PAIR.memberBId}:${messageId(index)}`;

describe("dmWindowUnits", () => {
  it.effect("sessionizes a pair and counts its latest window once it grows to two messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.memberChatMessage.createMany({
        data: [
          ...Array.makeBy(6, (index) => message(index + 1, BASE + index * 10 * MINUTE)),
          message(7, BASE + 9 * HOUR),
        ],
      });

      const first = yield* dmWindowUnits({
        organizationId: REINTERSECT_ORG_ID,
        pairs: [{ memberAId: PAIR.memberBId, memberBId: PAIR.memberAId }],
        after: Option.some({ at: BASE - 1, id: "" }),
        through: { at: BASE + 9 * HOUR, id: messageId(7) },
      });

      expect(Array.map(first, ({ draft }) => draft.sourceKey)).toStrictEqual([keyOf(1), keyOf(7)]);
      expect(first[0]?.draft).toMatchObject({
        kind: "dmWindow",
        sourceId: messageId(1),
        gateKey: pairStoryGate(PAIR.memberAId, PAIR.memberBId),
        roomKey: pairStoryGate(PAIR.memberAId, PAIR.memberBId),
        eligibility: StoryUnitEligibility.Eligible(),
        startedAt: new Date(BASE),
        lastActivityAt: new Date(BASE + 50 * MINUTE),
        participantIds: [PAIR.memberAId, PAIR.memberBId],
      });
      expect(first[1]?.draft.eligibility).toStrictEqual(
        StoryUnitEligibility.Ineligible({ reason: "fewMessages" }),
      );

      yield* upsertStoryUnits(Array.map(first, ({ draft }) => draft));
      yield* db.memberChatMessage.createMany({ data: [message(8, BASE + 10 * HOUR)] });

      const second = yield* dmWindowUnits({
        organizationId: REINTERSECT_ORG_ID,
        pairs: [PAIR],
        after: Option.some({ at: BASE + 9 * HOUR, id: messageId(7) }),
        through: { at: BASE + 10 * HOUR, id: messageId(8) },
      });

      expect(Array.map(second, ({ draft }) => draft.sourceKey)).toStrictEqual([keyOf(7)]);
      expect(second[0]?.draft).toMatchObject({
        eligibility: StoryUnitEligibility.Eligible(),
        startedAt: new Date(BASE + 9 * HOUR),
        lastActivityAt: new Date(BASE + 10 * HOUR),
        participantIds: [PAIR.memberAId, PAIR.memberBId],
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
