import { describe, expect, it } from "@effect/vitest";
import { Array, Either, Schema } from "effect";
import {
  STORY_RELABEL_MAX_CHANGES,
  storyRefreshCauseKey,
  storyRefreshCauseName,
  WriteStoryPayload,
} from "./contract.ts";

const CONFIRMED = {
  before: { name: "Fabia Rossi", probable: true },
  after: { name: "Fabia Rossi", probable: false },
};

const relabeled = (changes: ReadonlyArray<typeof CONFIRMED>) => ({
  _tag: "speakersRelabeled" as const,
  sourceRef: { kind: "call" as const, id: "call_1" },
  changes,
});

const decode = (refreshCause: unknown) =>
  Schema.decodeUnknownEither(WriteStoryPayload)({
    storyId: "story_1",
    reason: "correction",
    urgency: "urgent",
    deadlineAt: 0,
    refreshCause,
  });

describe("speakersRelabeled refresh cause", () => {
  it("carries before and after credits through the write payload", () => {
    expect(Either.getOrNull(decode(relabeled([CONFIRMED])))?.refreshCause).toStrictEqual(
      relabeled([CONFIRMED]),
    );
    expect(Either.isRight(decode("staleNow"))).toBe(true);
  });

  it("needs at least one change and caps how many it carries", () => {
    expect(Either.isLeft(decode(relabeled([])))).toBe(true);
    expect(
      Either.isLeft(decode(relabeled(Array.replicate(CONFIRMED, STORY_RELABEL_MAX_CHANGES + 1)))),
    ).toBe(true);
  });

  it("keys each distinct relabel apart and keeps plain causes as they were", () => {
    const renamed = { before: CONFIRMED.before, after: { name: "Kai Ng", probable: false } };

    expect(storyRefreshCauseKey("staleNow")).toBe("staleNow");
    expect(storyRefreshCauseKey(relabeled([CONFIRMED]))).toMatch(/^speakersRelabeled-call-call_1-/);
    expect(storyRefreshCauseKey(relabeled([CONFIRMED]))).toBe(
      storyRefreshCauseKey(relabeled([CONFIRMED])),
    );
    expect(storyRefreshCauseKey(relabeled([CONFIRMED]))).not.toBe(
      storyRefreshCauseKey(relabeled([CONFIRMED, renamed])),
    );
    expect(storyRefreshCauseName(relabeled([CONFIRMED]))).toBe("speakersRelabeled");
  });
});
