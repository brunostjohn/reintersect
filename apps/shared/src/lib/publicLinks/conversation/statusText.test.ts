import type { PublicChatStatusWire } from "./statusText";
import { LOOP_PHASES } from "@reintersect/effect/schema/circleChat";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { PUBLIC_CHAT_STORY_FIXTURES } from "$lib/publicLinks/publicChatStoryFixture";
import { publicStatusLabel, shownWhereStands, showsLine, showsStatus } from "./statusText";

const { conversation, conversationLineHidden, outcomeWaiting } = PUBLIC_CHAT_STORY_FIXTURES;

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

describe("showsLine", () => {
  it("shows a line only when it is worth showing and the conversation is engaged", () => {
    expect(showsLine({ lineShown: true, engaged: true })).toBe(true);
    expect(showsLine({ lineShown: false, engaged: true })).toBe(false);
    expect(showsLine({ lineShown: true, engaged: false })).toBe(false);
  });

  it("shows the line of a card that predates either flag", () => {
    expect(showsLine({})).toBe(true);
  });
});

describe("shownWhereStands", () => {
  it("keeps a line worth showing and drops one that isn't", () => {
    expect(shownWhereStands(conversation.payload.card)).toBe(conversation.payload.card.whereStands);
    expect(shownWhereStands(conversationLineHidden.payload.card)).toBeNull();
  });

  it("drops the line of a conversation that isn't engaged", () => {
    const { card } = conversation.payload;

    expect(shownWhereStands({ ...card, status: { ...card.status, engaged: false } })).toBeNull();
  });
});

describe("showsStatus", () => {
  it("hides Discussing until the conversation has earned it", () => {
    expect(showsStatus({ phase: "discussing", engaged: false })).toBe(false);
    expect(showsStatus({ phase: "discussing", engaged: true })).toBe(true);
  });

  it("shows every other phase whether or not the conversation is engaged", () => {
    const others = Array.filter(LOOP_PHASES, (phase) => phase !== "discussing");

    expect(Array.map(others, (phase) => showsStatus({ phase, engaged: false }))).toEqual(
      Array.map(others, () => true),
    );
  });

  it("shows Discussing for a card that predates the engaged flag", () => {
    expect(showsStatus({ phase: "discussing" })).toBe(true);
  });
});
