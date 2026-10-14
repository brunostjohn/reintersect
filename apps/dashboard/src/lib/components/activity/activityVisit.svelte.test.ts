import type { ActivityItemSource } from "./activityEntry";
import { describe, expect, it } from "vitest";
import { ActivityVisit } from "./activityVisit.svelte";

const row = (id: string, reasonAt: number): ActivityItemSource => ({
  id,
  subjectId: id,
  subjectKind: "conversation",
  tier: "needsYou",
  reason: "waitingOnYou",
  titleByMachine: false,
  state: "new",
  newCount: 1,
  urgency: 0,
  reasonAt,
  lastEventAt: reasonAt,
});

describe("ActivityVisit", () => {
  it("keeps a completed reply at its original position with fresh content across tab changes", () => {
    const visit = new ActivityVisit();
    const first = row("first", 30);
    const middle = row("middle", 20);
    const last = row("last", 10);
    visit.remember(middle, "needsYou");
    const completed = { ...middle, state: "done" as const, reasonAt: 1, title: "Updated title" };

    expect(visit.retained([completed], "worthKnowing")).toEqual([]);
    const retained = visit.retained([completed], "needsYou");
    expect(visit.rows([first, last], retained, "needsYou")).toEqual([first, completed, last]);
    expect(visit.rows([first, completed, last], retained, "needsYou")).toHaveLength(3);
    expect(new ActivityVisit().retained([completed], "needsYou")).toEqual([]);
  });

  it("drops explicit dismissals, absent rows and snoozed rows, and never retains old done items", () => {
    const visit = new ActivityVisit();
    const item = row("reply", 10);
    const completed = { ...item, state: "done" as const };
    visit.remember(completed, "needsYou");
    expect(visit.ids).toEqual([]);
    visit.remember(item, "needsYou");
    expect(visit.retained([], "needsYou")).toEqual([]);
    expect(visit.retained([{ ...item, state: "snoozed" }], "needsYou")).toEqual([]);
    visit.dismiss(item.id);
    expect(visit.retained([completed], "needsYou")).toEqual([]);
  });

  it("updates revived items in place without duplicates", () => {
    const visit = new ActivityVisit();
    const item = row("reply", 10);
    visit.remember(item, "needsYou");
    const revived = { ...item, reasonAt: 40 };
    const retained = visit.retained([revived], "needsYou");

    expect(retained).toEqual([revived]);
    expect(visit.rows([row("other", 20), revived], retained, "needsYou")).toEqual([
      row("other", 20),
      revived,
    ]);
  });

  it("uses current ranking in the destination tab after promotion", () => {
    const visit = new ActivityVisit();
    const item = { ...row("promoted", 10), tier: "worthKnowing" as const };
    visit.remember(item, "worthKnowing");
    const promoted = { ...item, tier: "needsYou" as const, reasonAt: 30 };
    const other = row("other", 20);

    expect(visit.retained([promoted], "needsYou")).toEqual([]);
    expect(visit.rows([promoted, other], [], "needsYou")).toEqual([promoted, other]);
  });

  it("restores a dismissed completed item at its original position", () => {
    const visit = new ActivityVisit();
    const item = row("completed", 30);
    visit.remember(item, "needsYou");
    const completed = { ...item, state: "done" as const, reasonAt: 1 };
    visit.dismiss(item.id);
    expect(visit.ids).toEqual([]);
    visit.restore(item.id);

    const retained = visit.retained([completed], "needsYou");
    const other = row("other", 20);
    expect(visit.rows([other], retained, "needsYou")).toEqual([completed, other]);
  });
});
