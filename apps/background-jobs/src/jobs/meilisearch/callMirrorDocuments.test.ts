import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { buildCallMirrorDocument } from "./callMirrorDocuments";
import { CALL_MIRROR_ROW, CALL_ORIGIN_MS } from "./callTranscriptFixtures";

describe("buildCallMirrorDocument", () => {
  it.effect(
    "indexes a mirrored call in the peer's circle with who joined and the summary lead",
    () =>
      Effect.gen(function* () {
        expect(yield* buildCallMirrorDocument(CALL_MIRROR_ROW)).toStrictEqual({
          id: "callmirror_mirror-1",
          orgId: "org-2",
          circleIds: ["circle-2"],
          kind: "call",
          callId: "mirror-1",
          postId: "post-2",
          teamSlug: "partners",
          title: "Launch sync with Rocicorp",
          text: [
            "Launch sync with Rocicorp",
            "Launch timing",
            "The team agreed to ship on Friday after the review.",
            "Dana Okafor · Rocicorp, Ada Lovelace, Sam",
          ].join("\n"),
          createdAt: CALL_ORIGIN_MS,
          speakerName: null,
          speakerProbable: false,
          speakerMemberId: null,
          summaryKind: null,
          segmentSeq: null,
          startMs: null,
          messageId: null,
        });
      }),
  );

  it.effect("falls back to the conversation title and names only the people", () =>
    Effect.gen(function* () {
      const document = yield* buildCallMirrorDocument({
        ...CALL_MIRROR_ROW,
        title: null,
        summary: null,
      });

      expect(document.title).toBe("Launch plan");
      expect(document.text).toBe("Launch plan\nDana Okafor · Rocicorp, Ada Lovelace, Sam");
    }),
  );
});
