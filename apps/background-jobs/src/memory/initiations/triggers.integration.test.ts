import type { ConsolidationCandidateGroup } from "#memory/consolidation/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  emptyContent,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Match } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { recordConflictInitiations } from "#memory/initiations/triggers";

const IMPORT_ID = "initiations-import";
const IMPORTED_COMMENT_ID = "initiations-imported-comment";
const LIVE_COMMENT_ID = "initiations-live-comment";
const PROMOTED_POST_ID = "initiations-promoted-post";
const WINDOW_MESSAGE_ID = "initiations-window-message";
const NIGHTLY_PASS = new Date("2026-09-17T05:45:00.000Z");
const OBSERVED_AT = new Date("2026-08-01T10:00:00.000Z");

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), PosthogTestLayer);

const archiveRow = (id: string) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  provider: "slack" as const,
  teamId: ALL_HANDS_TEAM_ID,
  sourceChannelId: "C_ENG",
  sourceChannelName: "eng",
  sourceMessageId: id,
  kind: "message" as const,
  plainText: "Mara owns onboarding.",
  createdAt: OBSERVED_AT,
});

const seedSources = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      historyMode: "chat",
      status: "completed",
    },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: PROMOTED_POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: emptyContent,
      teamId: ALL_HANDS_TEAM_ID,
      title: emptyContent,
    },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map([IMPORTED_COMMENT_ID, LIVE_COMMENT_ID], (id) => ({
      id,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument("Mara owns onboarding."),
      teamId: ALL_HANDS_TEAM_ID,
    })),
  });
  yield* db.chatArchiveMessage.createMany({
    data: [
      { ...archiveRow("initiations-archive-comment"), commentId: IMPORTED_COMMENT_ID },
      { ...archiveRow("initiations-archive-post"), postId: PROMOTED_POST_ID },
      archiveRow(WINDOW_MESSAGE_ID),
    ],
  });
});

type Provenance =
  | { readonly kind: "reply"; readonly replyId: string }
  | { readonly kind: "post"; readonly postId: string }
  | { readonly kind: "window"; readonly eventId: string };

const provenanceRow = Match.type<Provenance>().pipe(
  Match.discriminatorsExhaustive("kind")({
    reply: ({ replyId }) => ({
      sourceKind: "reply" as const,
      sourceKey: `reply:${replyId}`,
      replyId,
      observedAt: OBSERVED_AT,
    }),
    post: ({ postId }) => ({
      sourceKind: "post" as const,
      sourceKey: `post:${postId}`,
      postId,
      observedAt: OBSERVED_AT,
    }),
    window: ({ eventId }) => ({
      sourceKind: "connector" as const,
      sourceKey: `connector:slack:C_ENG:2026-08-01:${eventId}`,
      eventId,
      externalRef: "slack:C_ENG:2026-08-01",
      observedAt: OBSERVED_AT,
    }),
  }),
);

interface SeedMemoryOptions {
  readonly id: string;
  readonly aboutMemberId: string;
  readonly sources: ReadonlyArray<Provenance>;
}

const seedMemory = Effect.fn("test.seedConflictMemory")(function* ({
  id,
  aboutMemberId,
  sources,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "knowledge",
      text: `${id} owns onboarding.`,
      contentHash: id,
      aboutMemberId,
      provenance: { create: Array.map(sources, (source) => provenanceRow(source)) },
    },
  });
});

const conflict = (
  older: SeedMemoryOptions,
  newer: SeedMemoryOptions,
): ConsolidationCandidateGroup => ({
  groupId: `${older.id}-${newer.id}`,
  scope: { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
  memories: [
    {
      aboutMemberId: older.aboutMemberId,
      createdAt: new Date("2026-08-02T09:00:00.000Z"),
      id: older.id,
      kind: "knowledge",
      salience: "useful",
      text: `${older.id} owns onboarding.`,
      validUntil: null,
    },
    {
      aboutMemberId: newer.aboutMemberId,
      createdAt: new Date("2026-09-12T09:00:00.000Z"),
      id: newer.id,
      kind: "knowledge",
      salience: "useful",
      text: `${newer.id} owns onboarding.`,
      validUntil: null,
    },
  ],
});

const IMPORTED_REPLY: SeedMemoryOptions = {
  id: "memory-imported-reply",
  aboutMemberId: BRUNO_MEMBER_ID,
  sources: [{ kind: "reply", replyId: IMPORTED_COMMENT_ID }],
};

const IMPORTED_WINDOW: SeedMemoryOptions = {
  id: "memory-imported-window",
  aboutMemberId: FABIA_MEMBER_ID,
  sources: [{ kind: "window", eventId: WINDOW_MESSAGE_ID }],
};

const IMPORTED_POST: SeedMemoryOptions = {
  id: "memory-imported-post",
  aboutMemberId: FABIA_MEMBER_ID,
  sources: [{ kind: "post", postId: PROMOTED_POST_ID }],
};

const LIVE_REPLY: SeedMemoryOptions = {
  id: "memory-live-reply",
  aboutMemberId: FABIA_MEMBER_ID,
  sources: [{ kind: "reply", replyId: LIVE_COMMENT_ID }],
};

const IMPORTED_AND_LIVE: SeedMemoryOptions = {
  id: "memory-imported-and-live",
  aboutMemberId: FABIA_MEMBER_ID,
  sources: [
    { kind: "reply", replyId: IMPORTED_COMMENT_ID },
    { kind: "reply", replyId: LIVE_COMMENT_ID },
  ],
};

const initiationsFiled = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentInitiation.findMany({
    where: { organizationId: REINTERSECT_ORG_ID, trigger: "work_fact_conflict" },
    orderBy: { memberId: "asc" },
    select: { memberId: true, memoryIds: true },
  }),
);

describe("recordConflictInitiations against stored provenance", () => {
  it.effect("never raises a conflict that only imported history holds", () =>
    Effect.gen(function* () {
      yield* seedSources;
      yield* Effect.forEach([IMPORTED_REPLY, IMPORTED_WINDOW, IMPORTED_POST], seedMemory);

      yield* recordConflictInitiations({
        groups: [
          conflict(IMPORTED_REPLY, IMPORTED_WINDOW),
          conflict(IMPORTED_REPLY, IMPORTED_POST),
        ],
        now: NIGHTLY_PASS,
        organizationId: REINTERSECT_ORG_ID,
      });

      expect(yield* initiationsFiled).toEqual([]);
    }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
  );

  it.effect("raises a conflict when one side was said live, even beside imported sources", () =>
    Effect.gen(function* () {
      yield* seedSources;
      yield* Effect.forEach([IMPORTED_REPLY, LIVE_REPLY, IMPORTED_AND_LIVE], seedMemory);

      yield* recordConflictInitiations({
        groups: [conflict(IMPORTED_REPLY, LIVE_REPLY)],
        now: NIGHTLY_PASS,
        organizationId: REINTERSECT_ORG_ID,
      });

      const live = yield* initiationsFiled;

      yield* recordConflictInitiations({
        groups: [conflict(IMPORTED_REPLY, IMPORTED_AND_LIVE)],
        now: new Date(NIGHTLY_PASS.getTime() + 24 * 60 * 60 * 1000),
        organizationId: REINTERSECT_ORG_ID,
      });

      const mixed = Array.filter(
        yield* initiationsFiled,
        ({ memoryIds }) => !Array.contains(memoryIds, LIVE_REPLY.id),
      );

      expect(Array.map(live, ({ memoryIds }) => memoryIds)).toEqual([
        [IMPORTED_REPLY.id, LIVE_REPLY.id],
        [IMPORTED_REPLY.id, LIVE_REPLY.id],
      ]);
      expect(Array.map(mixed, ({ memoryIds }) => memoryIds)).toEqual([
        [IMPORTED_REPLY.id, IMPORTED_AND_LIVE.id],
        [IMPORTED_REPLY.id, IMPORTED_AND_LIVE.id],
      ]);
    }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
  );
});
