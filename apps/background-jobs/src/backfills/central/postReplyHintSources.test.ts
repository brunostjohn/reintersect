import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { PostReplyHintSourcesBackfill } from "./postReplyHintSources";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };
const APP = "https://app.reintersect.com/circles/all-hands";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const memory = (memoryId: string, permalink: string | null) => ({
  kind: "memory",
  memoryId,
  memoryKind: "work_state",
  text: "Mira moved the digest window to four hours.",
  recordedOn: BEFORE.getTime(),
  sourceLabel: "Reply",
  permalink,
});

const DECISION = {
  kind: "decision",
  decisionId: "decision-digest",
  postId: "post-digest",
  teamSlug: "all-hands",
  title: "Digest windows are four hours",
  permalink: `${APP}/conversation/post-digest`,
};

const MESSAGES = [
  "hint-question-linked",
  "hint-question-none",
  "hint-question-failed",
  "cited-chat",
  "cited-reply",
];

const HINTS = [
  {
    id: "hint-linked",
    replyId: "hint-question-linked",
    status: "answered" as const,
    citations: [
      DECISION,
      memory("memory-chat", `${APP}#chat-cited-chat`),
      memory("memory-reply", `${APP}/conversation/post-digest#reply-parent-subreply-cited-reply`),
      memory("memory-call", `${APP}/conversation/post-digest/call/call-1/summary?segment=3`),
      memory("memory-gone", `${APP}#chat-deleted-message`),
      memory("memory-unlinked", null),
    ],
  },
  {
    id: "hint-none",
    replyId: "hint-question-none",
    status: "answered" as const,
    citations: [DECISION],
  },
  {
    id: "hint-failed",
    replyId: "hint-question-failed",
    status: "failed" as const,
    citations: [memory("memory-failed", `${APP}#chat-cited-chat`)],
  },
];

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(MESSAGES, (id) => ({
      id,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc(id),
      createdAt: BEFORE,
    })),
  });
  yield* db.postReplyHint.createMany({
    data: Array.map(HINTS, (hint) => ({
      ...hint,
      organizationId: REINTERSECT_ORG_ID,
      answer: "Four hours.",
      promptVersion: "test",
      modelId: "test",
      createdAt: BEFORE,
    })),
  });
});

const BY_MEMORY = Order.mapInput(
  Order.string,
  ({ memoryId }: { readonly memoryId: string }) => memoryId,
);

const readSources = Effect.flatMap(PrismaService, (db) =>
  db.postReplyHintSource
    .findMany({ select: { hintId: true, memoryId: true, messageId: true } })
    .pipe(Effect.map((rows) => Array.sort(rows, BY_MEMORY))),
);

const processRequest = (
  hintId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "replyHint", id: hintId, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  PostReplyHintSourcesBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: true });

describe("PostReplyHintSourcesBackfill", () => {
  it.effect(
    "discovers answered hints with no source rows, inside the scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const elsewhere = yield* discover({ kind: "workspaces", workspaceIds: ["elsewhere"] });

        expect(everywhere.items).toEqual([
          {
            kind: "replyHint",
            id: "hint-linked",
            workspaceIds: [REINTERSECT_ORG_ID],
            attributes: {},
          },
          {
            kind: "replyHint",
            id: "hint-none",
            workspaceIds: [REINTERSECT_ORG_ID],
            attributes: {},
          },
        ]);
        expect(everywhere.nextCursor).toBeNull();
        expect(elsewhere.items).toEqual([]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "links the chat messages a hint's memory sources point at that still exist, once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* PostReplyHintSourcesBackfill.process(processRequest("hint-linked"));
        const rerun = yield* PostReplyHintSourcesBackfill.process(processRequest("hint-linked"));

        const after = yield* discover(EVERYWHERE);

        expect(result).toEqual({ status: "succeeded", metrics: { linked: 2 } });
        expect(rerun).toEqual({ status: "succeeded", metrics: { linked: 0 } });
        expect(yield* readSources).toEqual([
          { hintId: "hint-linked", memoryId: "memory-chat", messageId: "cited-chat" },
          { hintId: "hint-linked", memoryId: "memory-reply", messageId: "cited-reply" },
        ]);
        expect(Array.map(after.items, ({ id }) => id)).toEqual(["hint-none"]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a hint that cites no message, and one outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const elsewhere = processRequest("hint-linked", {
          kind: "workspaces",
          workspaceIds: ["elsewhere"],
        });
        const none = yield* PostReplyHintSourcesBackfill.process(processRequest("hint-none"));
        const outside = yield* PostReplyHintSourcesBackfill.process(elsewhere);

        expect(none).toEqual({ status: "skipped", reason: "no_message_sources" });
        expect(outside).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(yield* readSources).toEqual([]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
