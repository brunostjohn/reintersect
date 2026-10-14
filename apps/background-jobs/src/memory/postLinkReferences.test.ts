import type { QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { loadReferencedPostIds } from "#memory/postLinkReferences";

const CALL_POST_ID = "references-call-post";

const CALL_MESSAGE_POST_ID = "references-call-message-post";

const CALL_SUMMARY_POST_ID = "references-call-summary-post";

const untouchedDatabase = Layer.succeed(PrismaService, {} as never);

const CIRCLE_CALL: QuoteSource = {
  kind: "call",
  id: "references-circle-call",
  postId: CALL_POST_ID,
  fromSeq: 2,
  toSeq: 3,
  startMs: 6000,
  spokenAt: 1_790_000_006_000,
};

const DM_CALL: QuoteSource = {
  kind: "call",
  id: "references-dm-call",
  postId: null,
  fromSeq: 4,
  toSeq: 6,
  startMs: 872_000,
  spokenAt: 1_790_000_872_000,
};

const CALL_MESSAGE: QuoteSource = {
  kind: "callMessage",
  id: "references-call-message",
  callId: "references-circle-call",
  postId: CALL_MESSAGE_POST_ID,
  teamSlug: "all-hands",
  authorName: "Fabia",
  sentAt: 1_790_000_010_000,
};

const CALL_SUMMARY: QuoteSource = {
  kind: "callSummary",
  id: "references-circle-call",
  postId: CALL_SUMMARY_POST_ID,
  teamSlug: "all-hands",
  target: { _tag: "nextStep", index: 0 },
};

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

const quote = (source: object): JSONContent => ({
  type: "quote",
  attrs: { source, anchor: { exact: "the quoted words", prefix: "", suffix: "", start: 0 } },
  content: [paragraph("the quoted words")],
});

describe("loadReferencedPostIds call quotes", () => {
  it.effect("returns the conversation each circle call quote came from", () =>
    Effect.gen(function* () {
      const references = yield* loadReferencedPostIds({
        inPost: [doc(quote(CIRCLE_CALL), quote(CALL_MESSAGE))],
        inReplies: [doc(quote(CALL_SUMMARY), paragraph("Agreed"))],
      });

      expect(references).toEqual({
        inPost: [CALL_POST_ID, CALL_MESSAGE_POST_ID],
        inReplies: [CALL_SUMMARY_POST_ID],
      });
    }).pipe(Effect.provide(untouchedDatabase)),
  );

  it.effect("returns no conversation for a 1:1 call quote", () =>
    Effect.gen(function* () {
      const references = yield* loadReferencedPostIds({
        inPost: [doc(quote(DM_CALL), paragraph("From our call"))],
        inReplies: [doc(quote(DM_CALL))],
      });

      expect(references).toEqual({ inPost: [], inReplies: [] });
    }).pipe(Effect.provide(untouchedDatabase)),
  );

  it.effect("returns no conversation for a call message or summary quote without one", () =>
    Effect.gen(function* () {
      const references = yield* loadReferencedPostIds({
        inPost: [doc(quote({ ...CALL_MESSAGE, postId: null }))],
        inReplies: [doc(quote({ ...CALL_SUMMARY, postId: null }))],
      });

      expect(references).toEqual({ inPost: [], inReplies: [] });
    }).pipe(Effect.provide(untouchedDatabase)),
  );

  it.effect("keeps the circle call's conversation beside quotes that have none", () =>
    Effect.gen(function* () {
      const references = yield* loadReferencedPostIds({
        inPost: [
          doc(quote(DM_CALL), quote(CIRCLE_CALL)),
          doc(quote({ ...CALL_MESSAGE, postId: null })),
        ],
        inReplies: [doc(quote({ ...CALL_SUMMARY, postId: null }), quote(DM_CALL))],
      });

      expect(references).toEqual({ inPost: [CALL_POST_ID], inReplies: [] });
    }).pipe(Effect.provide(untouchedDatabase)),
  );
});
