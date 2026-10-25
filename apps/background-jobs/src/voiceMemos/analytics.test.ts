import type { LoadedVoiceMemo } from "./load.ts";
import { describe, expect, it } from "@effect/vitest";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, Effect } from "effect";
import { captureFailed } from "./analytics.ts";

const memoAt = (attempt: number) =>
  ({
    id: "memo-1",
    organizationId: "org-1",
    fileUploadId: "upload-1",
    teamId: "team-1",
    commentId: "comment-1",
    memberChatMessageId: null,
    senderMemberId: "member-1",
    durationMs: 12_000,
    status: "transcribing",
    attempt,
    transcriptRevision: 0,
    createdAt: new Date("2026-10-23T09:00:00.000Z"),
    fileUpload: { objectUrl: "voice/memos/memo-1.webm", bucket: "aphrodite" },
    sender: { userId: "user-1" },
    team: { name: "Launch" },
    comment: null,
    memberChatMessage: null,
    _count: { speakers: 0 },
  }) satisfies LoadedVoiceMemo;

describe("captureFailed", () => {
  it.effect("records one failure per attempt, so a retry's failure is not deduplicated", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* captureFailed({ memo: memoAt(0), reason: "transcription" });
      yield* captureFailed({ memo: memoAt(0), reason: "transcription" });
      yield* captureFailed({ memo: memoAt(1), reason: "transcription" });

      const events = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "voice_memo_transcription_failed",
      );
      const [first, again, retried] = Array.map(events, ({ uuid }) => uuid);

      expect(events).toHaveLength(3);
      expect(first).toBeDefined();
      expect(again).toBe(first);
      expect(retried).not.toBe(first);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );
});
