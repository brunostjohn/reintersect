import CircleArrowRight from "@lucide/svelte/icons/circle-arrow-right";
import Handshake from "@lucide/svelte/icons/handshake";
import ListPlus from "@lucide/svelte/icons/list-plus";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import { describe, expect, it } from "vitest";
import { STORY_ITEM_LIST, STORY_ITEMS, STORY_VIEWER_MEMBER_ID } from "./contextFixtures";
import {
  canDoItem,
  itemDoItEcho,
  itemGlyph,
  itemKindLabel,
  itemLead,
  noteReaches,
  openItems,
  reachesLabel,
} from "./itemModel";

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

const localAt = (base: Date, offsetDays: number, hour: number) =>
  new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays, hour).getTime();

describe("openItems", () => {
  it("drops dismissed items and puts the latest moment first", () => {
    expect(openItems(STORY_ITEM_LIST).map((item) => item.id)).toEqual([
      STORY_ITEMS.agreement.id,
      STORY_ITEMS.ask.id,
      STORY_ITEMS.mine.id,
      STORY_ITEMS.theirs.id,
      STORY_ITEMS.note.id,
      STORY_ITEMS.anyone.id,
    ]);
  });

  it("breaks a tie on the call clock by the later segment", () => {
    const earlier = { ...STORY_ITEMS.ask, id: "a", atMs: 60_000, seq: 4 };
    const later = { ...STORY_ITEMS.ask, id: "b", atMs: 60_000, seq: 5 };

    expect(openItems([earlier, later]).map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("itemGlyph", () => {
  it("draws one glyph per kind", () => {
    expect(itemGlyph("note")).toBe(NotebookPen);
    expect(itemGlyph("action")).toBe(CircleArrowRight);
    expect(itemGlyph("ask")).toBe(ListPlus);
    expect(itemGlyph("agreement")).toBe(Handshake);
  });
});

describe("itemLead", () => {
  it("names who a note is for and who left it", () => {
    expect(itemLead(STORY_ITEMS.note)).toBe("Note for Austin · from Grace Hopper");
    expect(itemLead({ ...STORY_ITEMS.note, addresseeName: null })).toBe("Note from Grace Hopper");
  });

  it("names the owner, anyone when nobody has it, and agreed for an agreement", () => {
    expect(itemLead(STORY_ITEMS.theirs)).toBe("Alan Turing");
    expect(itemLead(STORY_ITEMS.anyone)).toBe("Anyone");
    expect(itemLead(STORY_ITEMS.ask)).toBe("Anyone");
    expect(itemLead(STORY_ITEMS.agreement)).toBe("Agreed");
  });

  it("only spells out the kinds the lead doesn't already say", () => {
    expect(itemKindLabel("action")).toBe("Action");
    expect(itemKindLabel("ask")).toBe("Asked");
    expect(itemKindLabel("note")).toBeNull();
    expect(itemKindLabel("agreement")).toBeNull();
  });
});

describe("canDoItem", () => {
  const viewerMemberId = STORY_VIEWER_MEMBER_ID;

  it("lets any member take an ask or an action nobody owns", () => {
    expect(canDoItem({ item: STORY_ITEMS.ask, viewerMemberId })).toBe(true);
    expect(canDoItem({ item: STORY_ITEMS.anyone, viewerMemberId })).toBe(true);
    expect(
      canDoItem({
        item: { ...STORY_ITEMS.ask, ...STORY_ITEMS.theirs, kind: "ask" },
        viewerMemberId,
      }),
    ).toBe(true);
  });

  it("keeps an owned action for its owner", () => {
    expect(canDoItem({ item: STORY_ITEMS.mine, viewerMemberId })).toBe(true);
    expect(canDoItem({ item: STORY_ITEMS.theirs, viewerMemberId })).toBe(false);
    expect(canDoItem({ item: STORY_ITEMS.mine, viewerMemberId: null })).toBe(false);
  });

  it("treats an action just handed to someone as owned before its participant row is known", () => {
    const handedToAlan = {
      ...STORY_ITEMS.anyone,
      ownerIdentity: "member:story-2",
      ownerName: "Alan Turing",
      ownerMemberId: "story-2",
    };
    const handedToViewer = { ...handedToAlan, ownerIdentity: "member:self", ownerMemberId: "self" };

    expect(handedToAlan.ownerParticipantId).toBeNull();
    expect(canDoItem({ item: handedToAlan, viewerMemberId })).toBe(false);
    expect(canDoItem({ item: handedToViewer, viewerMemberId })).toBe(true);
  });

  it("never offers a run for a guest's action, a note or an agreement", () => {
    const guestOwned = { ...STORY_ITEMS.theirs, ownerMemberId: null };

    expect(canDoItem({ item: guestOwned, viewerMemberId: null })).toBe(false);
    expect(canDoItem({ item: STORY_ITEMS.note, viewerMemberId })).toBe(false);
    expect(canDoItem({ item: STORY_ITEMS.agreement, viewerMemberId })).toBe(false);
  });

  it("hands Do it the item's id and moment", () => {
    expect(itemDoItEcho(STORY_ITEMS.ask)).toMatchObject({
      id: STORY_ITEMS.ask.id,
      text: STORY_ITEMS.ask.text,
      action: "doIt",
      atMs: STORY_ITEMS.ask.atMs,
    });
  });
});

describe("reachesLabel", () => {
  const now = new Date(2026, 8, 30, 15, 20);
  const nowMs = now.getTime();

  it("says today or tomorrow with the local time", () => {
    const later = localAt(now, 0, 18);
    const tomorrow = localAt(now, 1, 8);

    expect(reachesLabel({ name: "Austin", reachesAt: later, nowMs })).toBe(
      `Reaches Austin today at ${TIME.format(later)}`,
    );
    expect(reachesLabel({ name: "Austin", reachesAt: tomorrow, nowMs })).toBe(
      `Reaches Austin tomorrow at ${TIME.format(tomorrow)}`,
    );
  });

  it("names the weekday within the week and the date after it", () => {
    const friday = localAt(now, 3, 8);
    const nextMonth = localAt(now, 12, 8);
    const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(friday);
    const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(
      nextMonth,
    );

    expect(reachesLabel({ name: "Fabia", reachesAt: friday, nowMs })).toBe(
      `Reaches Fabia on ${weekday} at ${TIME.format(friday)}`,
    );
    expect(reachesLabel({ name: "Fabia", reachesAt: nextMonth, nowMs })).toBe(
      `Reaches Fabia on ${date} at ${TIME.format(nextMonth)}`,
    );
  });

  it("only speaks for a note that knows when it lands", () => {
    expect(noteReaches(STORY_ITEMS.note, Date.now())).toContain("Reaches Austin");
    expect(noteReaches({ ...STORY_ITEMS.note, reachesAt: null }, Date.now())).toBeNull();
    expect(noteReaches(STORY_ITEMS.mine, Date.now())).toBeNull();
  });
});
