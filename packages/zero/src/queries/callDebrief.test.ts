import type { Prisma } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Array, Effect, Order } from "effect";
import { createAllDbsLayer, queryJoins, runZQL, seedConversation } from "#__test__/index";
import { callDebriefQueries } from "#queries/callDebrief";
import { queries } from "#queries/index";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const DEBRIEF = {
  schemaVersion: 1 as const,
  lede: { text: "Northwind raised the seat price since Sep 2.", cites: ["mem_price1", "s4"] },
  annotations: [],
  carried: [
    {
      memoryId: "soc2promise",
      side: "them" as const,
      text: "Alex sends the SOC 2 report.",
      due: "2026-09-20",
      overdue: true,
      source: { callId: null, at: new Date("2026-09-02T15:00:00.000Z") },
    },
  ],
};

const seedFrensCall = Effect.fn("test.seedFrensCall")(function* (postIndex: number) {
  const db = yield* PrismaService;

  const callId = createId();

  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: FRENS_TEAM_ID,
      postId: testPostId(postIndex),
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      processingStatus: "ready",
      shareToken: callId,
      roomName: `call_${callId}`,
    },
  });

  return callId;
});

const seedCallWithDebrief = Effect.fn("test.seedCallWithDebrief")(function* (withDebrief: boolean) {
  const db = yield* PrismaService;

  const callId = yield* seedFrensCall(0);

  if (withDebrief) {
    yield* db.callDebrief.create({
      data: {
        callId,
        organizationId: REINTERSECT_ORG_ID,
        teamId: FRENS_TEAM_ID,
        debrief: DEBRIEF,
        promptVersion: "test",
        model: "test/model",
      },
    });
  }

  return callId;
});

const SEP_2 = new Date("2026-09-02T15:00:00.000Z");
const SEP_20 = new Date("2026-09-20T09:00:00.000Z");
const SEP_25 = new Date("2026-09-25T09:00:00.000Z");
const SEP_29 = new Date("2026-09-29T15:00:00.000Z");

type SourceInput = Prisma.AgentMemoryProvenanceUncheckedCreateWithoutMemoryInput;

interface SeedSourceMemoryOptions {
  readonly id: string;
  readonly teamId: string;
  readonly provenance: ReadonlyArray<SourceInput>;
  readonly forgottenAt?: Date | null;
  readonly supersededById?: string | null;
}

const seedSourceMemory = Effect.fn("test.seedSourceMemory")(function* ({
  id,
  teamId,
  provenance,
  forgottenAt = null,
  supersededById = null,
}: SeedSourceMemoryOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${teamId}`,
      teamId,
      kind: "knowledge",
      tag: "counterpart_fact",
      text: `Memory ${id}.`,
      contentHash: id,
      forgottenAt,
      supersededById,
      supersededAt: supersededById === null ? null : SEP_29,
      provenance: { create: [...provenance] },
    },
  });
});

const callSource = (callId: string, postId: string, observedAt: Date): SourceInput => ({
  sourceKind: "call",
  sourceKey: `call:${callId}:v1`,
  callId,
  postId,
  callTranscriptVersion: 1,
  observedAt,
});

const ALL_HANDS_POST_SOURCE: SourceInput = {
  sourceKind: "post",
  sourceKey: `post:${ALL_HANDS_DISCUSSION_POST_ID}`,
  postId: ALL_HANDS_DISCUSSION_POST_ID,
  observedAt: SEP_20,
};

const agentConversationSource = (conversationId: string): SourceInput => ({
  sourceKind: "agentConversation",
  sourceKey: `agentConversation:${conversationId}:conversation`,
  conversationId,
  observedAt: SEP_25,
});

describe("calls.debrief", () => {
  it("is registered under the calls queries", () => {
    expect(queries.calls.debrief).toBeDefined();
  });

  it.effect(
    "returns the debrief to a member of the call's circle and nothing to anyone else",
    Effect.fn(
      function* () {
        const callId = yield* seedCallWithDebrief(true);

        const visible = yield* runZQL(
          callDebriefQueries.debrief.fn({ args: { callId }, ctx: brunoCtx }),
        );
        const hidden = yield* runZQL(
          callDebriefQueries.debrief.fn({ args: { callId }, ctx: fabiaCtx }),
        );

        expect(visible?.callId).toBe(callId);
        expect(visible?.promptVersion).toBe("test");
        expect(visible?.debrief).toMatchObject({
          schemaVersion: 1,
          lede: { text: DEBRIEF.lede.text },
          carried: [{ memoryId: "soc2promise", side: "them", overdue: true }],
        });
        expect(hidden).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing when the session belongs to another workspace",
    Effect.fn(
      function* () {
        const callId = yield* seedCallWithDebrief(true);

        const foreign = yield* runZQL(
          callDebriefQueries.debrief.fn({
            args: { callId },
            ctx: { ...brunoCtx, orgId: "another-workspace" },
          }),
        );

        expect(foreign).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing for a call without a debrief",
    Effect.fn(
      function* () {
        const callId = yield* seedCallWithDebrief(false);

        const missing = yield* runZQL(
          callDebriefQueries.debrief.fn({ args: { callId }, ctx: brunoCtx }),
        );

        expect(missing).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("calls.debriefSources", () => {
  it.effect(
    "resolves the cited memories of the call's circle to their newest earlier source in that circle",
    Effect.fn(
      function* () {
        const callId = yield* seedFrensCall(0);
        const earlierCallId = yield* seedFrensCall(1);
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: SEP_25,
        });

        yield* seedSourceMemory({
          id: "frensfact",
          teamId: FRENS_TEAM_ID,
          provenance: [
            callSource(earlierCallId, testPostId(1), SEP_2),
            callSource(callId, testPostId(0), SEP_29),
            ALL_HANDS_POST_SOURCE,
            agentConversationSource(conversationId),
          ],
        });
        yield* seedSourceMemory({
          id: "frensold",
          teamId: FRENS_TEAM_ID,
          supersededById: "frensfact",
          provenance: [callSource(earlierCallId, testPostId(1), SEP_2)],
        });
        yield* seedSourceMemory({
          id: "frensprivate",
          teamId: FRENS_TEAM_ID,
          provenance: [ALL_HANDS_POST_SOURCE, agentConversationSource(conversationId)],
        });
        yield* seedSourceMemory({
          id: "frensforgotten",
          teamId: FRENS_TEAM_ID,
          forgottenAt: SEP_20,
          provenance: [callSource(earlierCallId, testPostId(1), SEP_2)],
        });
        yield* seedSourceMemory({
          id: "allhandsfact",
          teamId: ALL_HANDS_TEAM_ID,
          provenance: [ALL_HANDS_POST_SOURCE],
        });

        const args = {
          callId,
          teamId: FRENS_TEAM_ID,
          memoryIds: ["frensfact", "frensold", "frensprivate", "frensforgotten", "allhandsfact"],
        };
        const visible = yield* runZQL(
          callDebriefQueries.debriefSources.fn({ args, ctx: brunoCtx }),
        );
        const hidden = yield* runZQL(callDebriefQueries.debriefSources.fn({ args, ctx: fabiaCtx }));
        const foreign = yield* runZQL(
          callDebriefQueries.debriefSources.fn({
            args,
            ctx: { ...brunoCtx, orgId: "another-workspace" },
          }),
        );
        const byId = (id: string) => visible.find((row) => row.id === id);

        expect(
          Array.sort(
            Array.map(visible, ({ id }) => id),
            Order.string,
          ),
        ).toStrictEqual(["frensfact", "frensold", "frensprivate"]);
        expect(byId("frensfact")?.text).toBe("Memory frensfact.");
        expect(byId("frensfact")?.provenance).toMatchObject({
          sourceKind: "call",
          callId: earlierCallId,
          observedAt: SEP_2.getTime(),
          call: { id: earlierCallId, post: { id: testPostId(1), team: { id: FRENS_TEAM_ID } } },
        });
        expect(byId("frensold")?.provenance?.callId).toBe(earlierCallId);
        expect(byId("frensprivate")?.provenance ?? null).toBeNull();
        expect(hidden).toStrictEqual([]);
        expect(foreign).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reads another circle's memory only through that circle",
    Effect.fn(
      function* () {
        const callId = yield* seedFrensCall(0);

        yield* seedSourceMemory({
          id: "allhandsfact",
          teamId: ALL_HANDS_TEAM_ID,
          provenance: [ALL_HANDS_POST_SOURCE],
        });

        const throughFrens = yield* runZQL(
          callDebriefQueries.debriefSources.fn({
            args: { callId, teamId: FRENS_TEAM_ID, memoryIds: ["allhandsfact"] },
            ctx: brunoCtx,
          }),
        );
        const throughAllHands = yield* runZQL(
          callDebriefQueries.debriefSources.fn({
            args: { callId, teamId: ALL_HANDS_TEAM_ID, memoryIds: ["allhandsfact"] },
            ctx: brunoCtx,
          }),
        );

        expect(throughFrens).toStrictEqual([]);
        expect(Array.map(throughAllHands, ({ id }) => id)).toStrictEqual(["allhandsfact"]);
        expect(throughAllHands[0]?.provenance).toMatchObject({
          sourceKind: "post",
          post: { id: ALL_HANDS_DISCUSSION_POST_ID, team: { id: ALL_HANDS_TEAM_ID } },
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it("is registered under the calls queries", () => {
    expect(queries.calls.debriefSources).toBeDefined();
  });
});

describe("calls.debrief plan", () => {
  it("gates the debrief on its call with a plain exists pinned by id, never a scalar", () => {
    const joins = queryJoins(
      callDebriefQueries.debrief.fn({ args: { callId: "call-1" }, ctx: brunoCtx }),
    );

    expect(joins.find(({ path }) => path === "callDebrief>call")).toMatchObject({
      scalar: undefined,
      pins: ["id"],
    });
  });
});
