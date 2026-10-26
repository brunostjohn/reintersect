import type { ActivityReasonEntry } from "@reintersect/effect/schema";
import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { activitySubjectKey, legacyOpenRequest } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { ActivityRowsCatchUpBackfill } from "./activityRowsCatchUp";

const CUTOFF = new Date("2100-01-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };
const READ_AT = new Date("2026-10-20T09:00:00.000Z");
const MENTIONED_AT = new Date("2026-10-20T10:00:00.000Z");
const DONE_AT = new Date("2026-10-20T11:00:00.000Z");

const mention = (target: string): ActivityReasonEntry => ({
  reason: "mentioned",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: MENTIONED_AT.getTime(),
  sourceKey: `n-${target}`,
  target,
  verb: "reply",
});

const IN_CONVERSATION: ActivityReasonEntry = {
  reason: "inConversation",
  tier: "worthKnowing",
  actorId: FABIA_MEMBER_ID,
  at: READ_AT.getTime(),
  sourceKey: "n-activity",
  target: null,
  verb: null,
};

interface SeedRowOptions {
  readonly postId: string;
  readonly reasons: ReadonlyArray<ActivityReasonEntry>;
  readonly state: "new" | "seen" | "done";
  readonly tier: "needsYou" | "worthKnowing";
  readonly unread: boolean;
  readonly doneAt?: Date;
  readonly openRequests?: ReadonlyArray<ReturnType<typeof legacyOpenRequest>>;
}

const seedRow = Effect.fn("test.seedRow")(function* ({
  postId,
  reasons,
  state,
  tier,
  unread,
  doneAt,
  openRequests = [],
}: SeedRowOptions) {
  const db = yield* PrismaService;

  const lead = reasons[reasons.length - 1] ?? IN_CONVERSATION;

  yield* db.activityItem.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      subjectKey: activitySubjectKey("conversation", postId),
      subjectKind: "conversation",
      subjectId: postId,
      tier,
      reason: lead.reason,
      reasonAt: new Date(lead.at),
      reasons: [...reasons],
      lastEventAt: new Date(lead.at),
      state,
      seenAt: READ_AT,
      doneAt: doneAt ?? null,
      readAt: READ_AT,
      unread,
      openRequests: [...openRequests],
      hasOpenRequest: openRequests.length > 0,
    },
  });
});

const rowOf = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: {
          memberId: BRUNO_MEMBER_ID,
          subjectKey: activitySubjectKey("conversation", postId),
        },
      },
      select: {
        state: true,
        tier: true,
        unread: true,
        seenAt: true,
        readAt: true,
        doneAt: true,
        deletedAt: true,
        reasons: true,
        openRequests: true,
        hasOpenRequest: true,
      },
    }),
  );

const processRequest = (): ProcessBackfillOptions => ({
  scope: EVERYWHERE,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "workspace", id: REINTERSECT_ORG_ID, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = () =>
  ActivityRowsCatchUpBackfill.discover({
    scope: EVERYWHERE,
    cutoff: CUTOFF,
    cursor: null,
    parameters: {},
  });

const SUBJECT = (postId: string) => ({ kind: "conversation" as const, id: postId });

describe("ActivityRowsCatchUpBackfill", () => {
  it.effect(
    "re-derives rows an old writer touched after the migration and leaves reducer rows alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedRow({
          postId: "post-done",
          reasons: [mention("c-done"), IN_CONVERSATION],
          state: "done",
          tier: "needsYou",
          unread: false,
          doneAt: DONE_AT,
          openRequests: [legacyOpenRequest(SUBJECT("post-done"), mention("c-done"))],
        });
        yield* seedRow({
          postId: "post-mentioned",
          reasons: [IN_CONVERSATION, mention("c-new")],
          state: "new",
          tier: "needsYou",
          unread: false,
        });
        yield* seedRow({
          postId: "post-settled",
          reasons: [IN_CONVERSATION, mention("c-settled")],
          state: "new",
          tier: "needsYou",
          unread: false,
        });
        yield* db.activityRequestRecord.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            requestIdentity: "mention:c-settled",
            kind: "settled",
            at: READ_AT,
          },
        });
        yield* seedRow({
          postId: "post-current",
          reasons: [IN_CONVERSATION],
          state: "seen",
          tier: "worthKnowing",
          unread: false,
        });
        const current = yield* rowOf("post-current");

        expect((yield* discover()).items).toEqual([
          {
            kind: "workspace",
            id: REINTERSECT_ORG_ID,
            workspaceIds: [REINTERSECT_ORG_ID],
            attributes: { stale: 3 },
          },
        ]);
        expect(yield* ActivityRowsCatchUpBackfill.process(processRequest())).toEqual({
          status: "succeeded",
          metrics: { created: 3 },
        });

        expect(yield* rowOf("post-done")).toMatchObject({
          state: "done",
          unread: false,
          deletedAt: DONE_AT,
          doneAt: DONE_AT,
          readAt: DONE_AT,
          seenAt: DONE_AT,
          reasons: [IN_CONVERSATION],
          openRequests: [],
          hasOpenRequest: false,
          tier: "worthKnowing",
        });
        expect(
          yield* db.activityRequestRecord.findUniqueOrThrow({
            where: {
              memberId_requestIdentity: {
                memberId: BRUNO_MEMBER_ID,
                requestIdentity: "mention:c-done",
              },
            },
            select: { kind: true },
          }),
        ).toEqual({ kind: "dismissed" });
        expect(yield* rowOf("post-mentioned")).toMatchObject({
          state: "new",
          tier: "needsYou",
          unread: true,
          hasOpenRequest: true,
          openRequests: [{ identity: "mention:c-new", mode: "conversational" }],
        });
        expect(yield* rowOf("post-settled")).toMatchObject({
          state: "new",
          tier: "worthKnowing",
          unread: true,
          hasOpenRequest: false,
          openRequests: [],
        });
        expect(yield* rowOf("post-current")).toEqual(current);

        expect(yield* discover()).toEqual({ items: [], nextCursor: null });
        expect(yield* ActivityRowsCatchUpBackfill.process(processRequest())).toEqual({
          status: "skipped",
          reason: "already_complete",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );
});
