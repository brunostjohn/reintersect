import type { FixturePerson } from "$lib/story/chatPlayground/chatRowFixtures";
import type { BoardPhase, BoardStatusSource } from "./boardColumns";
import { describe, expect, it } from "vitest";
import { boardCardEstimate, LANE_CARD_TEXT_PX, showsWaitingChip } from "./boardCardEstimate";
import { boardItem } from "./boardColumns";
import { STORY_ADA, STORY_KAI, STORY_STATUSES, storyCard } from "./boardStoryFixtures";

const CONTEXT = { viewerId: "member-theo", teamSlug: "launch" };

const LANE = { textWidth: LANE_CARD_TEXT_PX, coarse: false };

const PHONE = { textWidth: 344, coarse: true };

interface CardOptions {
  readonly title: string;
  readonly whereStands: string | null;
  readonly phase?: BoardPhase;
  readonly waitingOn?: ReadonlyArray<FixturePerson>;
  readonly waitingOnRoom?: boolean;
  readonly status?: BoardStatusSource;
}

const card = ({
  title,
  whereStands,
  phase = "discussing",
  waitingOn = phase === "waiting" ? [STORY_KAI] : [],
  waitingOnRoom,
  status,
}: CardOptions) =>
  boardItem(
    storyCard({
      id: title,
      title,
      phase,
      whereStands,
      people: [STORY_ADA, STORY_KAI],
      waitingOn,
      waitingOnRoom,
      minutes: 30,
      messages: 4,
      status,
    }),
    CONTEXT,
  );

describe("boardCardEstimate", () => {
  it("does not reserve space for where-it-stands text that the board card does not render", () => {
    const title = "Launch tweet thread";

    expect(boardCardEstimate(card({ title, whereStands: null }), LANE)).toBe(64.5);
    expect(
      boardCardEstimate(card({ title, whereStands: "Ada handed it to Kai for Thursday." }), LANE),
    ).toBe(64.5);
    expect(
      boardCardEstimate(
        card({
          title,
          whereStands:
            "Theo's pricing out two vendors; Mira wants the custom domain tier before the annual renewal.",
        }),
        LANE,
      ),
    ).toBe(64.5);
  });

  it("does not reserve space while a description is pending", () => {
    const row = storyCard({
      id: "fresh",
      title: "Launch tweet thread",
      phase: "discussing",
      whereStands: null,
      people: [STORY_ADA, STORY_KAI],
      minutes: 1,
      messages: 1,
    });
    const fresh = boardItem(row, { ...CONTEXT, now: row.createdAt + 60_000 });
    const settled = boardItem(row, { ...CONTEXT, now: row.createdAt + 10 * 60_000 });

    expect(fresh.card.linePending).toBe(true);
    expect(settled.card.linePending).toBe(false);
    expect(boardCardEstimate(fresh, LANE)).toBe(64.5);
    expect(boardCardEstimate(settled, LANE)).toBe(64.5);
  });

  it("adds the waiting chip's taller footer", () => {
    expect(
      boardCardEstimate(
        card({ title: "Northwind contract", whereStands: null, phase: "waiting" }),
        LANE,
      ),
    ).toBe(68);
  });

  it("adds the chip for a question to the room, but not for a hand-set or generated waiting status", () => {
    const room = card({
      title: "OG image cache",
      whereStands: null,
      phase: "waiting",
      waitingOn: [],
      waitingOnRoom: true,
    });
    const handSet = card({
      title: "Hexclave contract",
      whereStands: null,
      phase: "waiting",
      waitingOn: [],
    });
    const legal = card({
      title: "Northwind contract",
      whereStands: null,
      phase: "waiting",
      waitingOn: [],
      status: STORY_STATUSES.legal,
    });

    expect(boardCardEstimate(room, LANE)).toBe(68);
    expect(showsWaitingChip(room.card.status)).toBe(true);
    expect(boardCardEstimate(handSet, LANE)).toBe(64.5);
    expect(showsWaitingChip(handSet.card.status)).toBe(false);
    expect(boardCardEstimate(legal, LANE)).toBe(64.5);
    expect(showsWaitingChip(legal.card.status)).toBe(false);
  });

  it("keeps a one-line title as tall as the touch-sized menu button on phones", () => {
    expect(
      boardCardEstimate(card({ title: "Launch tweet thread", whereStands: null }), PHONE),
    ).toBe(70.5);
  });
});
