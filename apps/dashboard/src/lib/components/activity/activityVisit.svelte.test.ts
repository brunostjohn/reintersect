import type { ActivityItemSource } from "./activityEntry";
import { describe, expect, it } from "vitest";
import { ActivityVisit } from "./activityVisit.svelte";

const row = (id: string, lastEventAt: number): ActivityItemSource => ({
  id,
  subjectId: id,
  subjectKind: "conversation",
  reason: "waitingOnYou",
  titleByMachine: false,
  unread: true,
  hasOpenRequest: false,
  lastEventAt,
});

describe("ActivityVisit", () => {
  it("keeps an opened row at its original position with fresh content", () => {
    const visit = new ActivityVisit();
    const first = row("first", 30);
    const middle = row("middle", 20);
    const last = row("last", 10);
    visit.remember(middle);
    const opened = { ...middle, unread: false, lastEventAt: 40, title: "Updated title" };

    const retained = visit.retained([opened]);
    expect(visit.rows([first, last], retained)).toEqual([first, opened, last]);
    expect(visit.rows([opened, first, last], retained)).toEqual([first, opened, last]);
    expect(new ActivityVisit().retained([opened])).toEqual([]);
  });

  it("never retains deleted or snoozed rows and drops explicit dismissals", () => {
    const visit = new ActivityVisit();
    const item = row("reply", 10);
    visit.remember({ ...item, deletedAt: 5 });
    expect(visit.ids).toEqual([]);
    visit.remember(item);
    expect(visit.retained([])).toEqual([]);
    expect(visit.retained([{ ...item, snoozedUntil: 99 }])).toEqual([]);
    visit.dismiss(item.id);
    expect(visit.retained([item])).toEqual([]);
  });

  it("restores a dismissed row at its original position", () => {
    const visit = new ActivityVisit();
    const item = row("restored", 30);
    visit.remember(item);
    visit.dismiss(item.id);
    expect(visit.ids).toEqual([]);
    visit.restore(item.id);

    const other = row("other", 20);
    expect(visit.rows([other], visit.retained([item]))).toEqual([item, other]);
  });

  it("forgets every placement when the visit restarts", () => {
    const visit = new ActivityVisit();
    visit.remember(row("one", 10));
    visit.forget();

    expect(visit.ids).toEqual([]);
  });
});
