import type { PublicChatStatusWire } from "./statusText";
import { describe, expect, it } from "vitest";
import { PUBLIC_CHAT_STORY_FIXTURES } from "$lib/publicLinks/publicChatStoryFixture";
import { publicStatusLabel } from "./statusText";

const { outcomeWaiting } = PUBLIC_CHAT_STORY_FIXTURES;

const [theo] = outcomeWaiting.payload.card.status.waitingOn;

const status = (overrides: Partial<PublicChatStatusWire>): PublicChatStatusWire => ({
  phase: "discussing",
  label: null,
  icon: null,
  waitingOn: [],
  ...overrides,
});

describe("publicStatusLabel", () => {
  it("names the phase", () => {
    expect(publicStatusLabel(status({ phase: "agreed" }))).toBe("Agreed");
    expect(publicStatusLabel(status({ phase: "quiet" }))).toBe("Quiet");
  });

  it("says who a waiting conversation is waiting on", () => {
    expect(publicStatusLabel(outcomeWaiting.payload.card.status)).toBe(
      "Waiting on Theo Park and 1 other",
    );
    expect(publicStatusLabel(status({ phase: "waiting", waitingOn: theo ? [theo] : [] }))).toBe(
      "Waiting on Theo Park",
    );
    expect(publicStatusLabel(status({ phase: "waiting" }))).toBe("Waiting");
  });

  it("prefers the circle's own name for a status", () => {
    expect(publicStatusLabel(status({ phase: "doing", label: "In review" }))).toBe("In review");
  });
});
