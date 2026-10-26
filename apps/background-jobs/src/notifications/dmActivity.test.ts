import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { clearDmDirect, markDmWaiting } from "#notifications/dmActivity";

const brunosDmRow = Effect.flatMap(PrismaService, (db) =>
  db.activityItem.findUniqueOrThrow({
    where: {
      memberId_subjectKey: { memberId: BRUNO_MEMBER_ID, subjectKey: `dm:${FABIA_MEMBER_ID}` },
    },
    select: { reason: true, tier: true, hasOpenRequest: true },
  }),
);

describe("DM structuring activity", () => {
  it.effect(
    "asks the member to reply while structuring says they are waited on, and settles only what the run read",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const evidence = yield* db.memberChatMessage.create({
          data: {
            content: { type: "doc", content: [] },
            fromMemberId: FABIA_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            kind: "message",
          },
          select: { id: true, createdAt: true },
        });

        yield* markDmWaiting({
          memberId: BRUNO_MEMBER_ID,
          partnerMemberId: FABIA_MEMBER_ID,
          evidenceMessageId: evidence.id,
        });
        const waiting = yield* brunosDmRow;

        yield* clearDmDirect({
          memberId: BRUNO_MEMBER_ID,
          partnerMemberId: FABIA_MEMBER_ID,
          throughAt: evidence.createdAt.getTime() - 1,
        });

        expect(yield* brunosDmRow).toMatchObject({ hasOpenRequest: true });

        yield* clearDmDirect({
          memberId: BRUNO_MEMBER_ID,
          partnerMemberId: FABIA_MEMBER_ID,
          throughAt: evidence.createdAt.getTime(),
        });

        expect(waiting).toMatchObject({
          reason: "waitingOnYou",
          tier: "needsYou",
          hasOpenRequest: true,
        });
        expect(yield* brunosDmRow).toMatchObject({ tier: "worthKnowing", hasOpenRequest: false });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
