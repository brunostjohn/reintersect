import { describe, expect, it } from "@effect/vitest";
import { commitInitiatorFromHistory } from "./commitInitiator";

const userEvent = (authorId: string) => ({
  userMessage: { authorId },
  assistantMessage: null,
});

const assistantEvent = (triggeredById: string | null) => ({
  userMessage: null,
  assistantMessage: { triggeredById },
});

describe("commitInitiatorFromHistory", () => {
  it("uses the newest user sender in ascending history order", () => {
    expect(
      commitInitiatorFromHistory([
        userEvent("member-owner"),
        assistantEvent("member-owner"),
        userEvent("member-collaborator"),
        assistantEvent("member-collaborator"),
      ]),
    ).toBe("member-collaborator");
  });

  it("falls back to the newest assistant trigger when compaction removed user events", () => {
    expect(
      commitInitiatorFromHistory([
        assistantEvent("member-owner"),
        assistantEvent("member-collaborator"),
      ]),
    ).toBe("member-collaborator");
  });

  it("returns undefined when history has no attribution sender", () => {
    expect(commitInitiatorFromHistory([])).toBeUndefined();
    expect(commitInitiatorFromHistory([assistantEvent(null)])).toBeUndefined();
  });
});
