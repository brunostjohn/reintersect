import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { buildCallDocument, buildCallDocuments } from "./callDocuments";
import { CALL_ORIGIN_MS, CALL_ROW, CALL_SEGMENTS } from "./callTranscriptFixtures";

const TURN_IDS = ["callturn_call-1_0", "callturn_call-1_2", "callturn_call-1_3"];

const SUMMARY_IDS = ["callsum_call-1_overview_0", "callsum_call-1_agreement_0"];

describe("buildCallDocument", () => {
  it("leads with the title, then the headline and overview, in the call's circle", () => {
    expect(buildCallDocument({ call: CALL_ROW, title: "Launch plan" })).toStrictEqual({
      id: "call_call-1",
      orgId: "org-1",
      circleIds: ["circle-1"],
      kind: "call",
      callId: "call-1",
      postId: "post-1",
      teamSlug: "launch",
      title: "Launch plan",
      text: "Launch plan\nLaunch timing\nThe team agreed to ship on Friday after the review.",
      createdAt: CALL_ORIGIN_MS,
      speakerName: null,
      speakerProbable: false,
      speakerMemberId: null,
      summaryKind: null,
      segmentSeq: null,
      startMs: null,
      messageId: null,
    });
  });

  it("is just the title when the call has no summary", () => {
    const document = buildCallDocument({
      call: { ...CALL_ROW, summary: null },
      title: "Launch plan",
    });

    expect(document.text).toBe("Launch plan");
  });
});

describe("buildCallDocuments", () => {
  const segmentsLayer = () => {
    const findMany = vi.fn(() => Effect.succeed(CALL_SEGMENTS));

    return {
      findMany,
      layer: Layer.succeed(PrismaService, { callTranscriptSegment: { findMany } } as never),
    };
  };

  it.effect("reads the summarised transcript and indexes the call, turns, chat and summary", () => {
    const { findMany, layer } = segmentsLayer();

    return buildCallDocuments(CALL_ROW).pipe(
      Effect.tap(({ chat, documents, turns }) =>
        Effect.sync(() => {
          expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { callId: "call-1", transcriptVersion: 2 } }),
          );
          expect(turns.map(({ id }) => id)).toStrictEqual(TURN_IDS);
          expect(chat.map(({ id, text }) => ({ id, text }))).toStrictEqual([
            { id: "callchat_chat-1", text: "Here is the launch doc." },
          ]);
          expect(documents.map(({ id }) => id)).toStrictEqual([
            "call_call-1",
            ...TURN_IDS,
            "callchat_chat-1",
            ...SUMMARY_IDS,
          ]);
          expect(new Set(documents.map(({ title }) => title))).toStrictEqual(
            new Set(["Launch plan"]),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("prefers the call's own title", () => {
    const { layer } = segmentsLayer();

    return buildCallDocuments({ ...CALL_ROW, title: " Launch sync " }).pipe(
      Effect.tap(({ documents }) =>
        Effect.sync(() => {
          expect(new Set(documents.map(({ title }) => title))).toStrictEqual(
            new Set(["Launch sync"]),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("indexes the call and its chat but no turns before a summary exists", () => {
    const { findMany, layer } = segmentsLayer();

    return buildCallDocuments({
      ...CALL_ROW,
      processingStatus: "skipped",
      summary: null,
      summaryTranscriptVersion: null,
    }).pipe(
      Effect.tap(({ documents, turns }) =>
        Effect.sync(() => {
          expect(turns).toStrictEqual([]);
          expect(documents.map(({ id }) => id)).toStrictEqual(["call_call-1", "callchat_chat-1"]);
          expect(findMany).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(layer),
    );
  });
});
