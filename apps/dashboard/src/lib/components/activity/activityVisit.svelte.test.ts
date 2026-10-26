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
    expect(visit.retained([{ ...item, snoozeUntilReply: true }])).toEqual([]);
    visit.dismiss(item.id);
    expect(visit.retained([item])).toEqual([]);
  });

  it("stops holding a row once it is dismissed, deleted, snoozed or the visit restarts", () => {
    const held = row("held", 10);
    const holding = () => {
      const visit = new ActivityVisit();
      visit.remember(held);

      return visit;
    };

    expect(holding().retained([held])).toEqual([held]);

    const dismissed = holding();
    dismissed.dismiss(held.id);
    expect(dismissed.retained([held])).toEqual([]);

    expect(holding().retained([{ ...held, deletedAt: 20 }])).toEqual([]);
    expect(holding().retained([{ ...held, snoozedUntil: 99 }])).toEqual([]);

    const restarted = holding();
    restarted.forget();
    expect(restarted.retained([held])).toEqual([]);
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

  it("moves a bumped row at once at the top and stages it while scrolled down", () => {
    const visit = new ActivityVisit();
    const top = row("top", 30);
    const bumped = row("bumped", 10);
    visit.observe([top, bumped], true);

    const moved = { ...bumped, lastEventAt: 40 };
    visit.observe([moved, top], true);
    expect(visit.waiting).toBe(0);
    expect(visit.rows([moved, top], visit.retained([]))).toEqual([moved, top]);

    const again = { ...moved, lastEventAt: 50 };
    visit.observe([again, top], false);
    expect(visit.waiting).toBe(1);
    expect(visit.rows([top], visit.retained([again]))).toEqual([again, top]);

    const later = { ...top, lastEventAt: 60 };
    visit.observe([later, again], false);
    expect(visit.rows([again], visit.retained([later, again]))).toEqual([again, later]);

    visit.release();
    expect(visit.waiting).toBe(0);
    expect(visit.rows([later, again], visit.retained([]))).toEqual([later, again]);
  });

  it("counts new rows above a scrolled list but not older pages paged in below", () => {
    const visit = new ActivityVisit();
    visit.observe([row("first", 30), row("second", 20)], true);

    visit.observe([row("older", 5)], false);
    expect(visit.waiting).toBe(0);

    visit.observe([row("newer", 40)], false);
    expect(visit.waiting).toBe(1);

    visit.observe([row("newer", 40)], true);
    expect(visit.waiting).toBe(0);
  });

  it("stops counting staged and new rows that were removed elsewhere", () => {
    const visit = new ActivityVisit();
    const top = row("top", 30);
    const bumped = row("bumped", 10);
    visit.observe([top, bumped], true);

    const again = { ...bumped, lastEventAt: 50 };
    const newer = row("newer", 40);
    visit.observe([again, newer, top], false);
    expect(visit.waitingIn(visit.rows([newer, top], visit.retained([again])))).toBe(2);

    const snoozed = { ...again, snoozedUntil: 99 };
    expect(visit.waitingIn(visit.rows([top], visit.retained([snoozed])))).toBe(0);
  });

  it("puts back the placements a bulk delete dismissed when it is undone", () => {
    const visit = new ActivityVisit();
    const kept = row("kept", 20);
    visit.remember(kept);

    const dismissed = visit.dismissAll([kept.id, "never-kept"]);
    expect(visit.ids).toEqual([]);

    visit.restoreAll(dismissed);
    expect(visit.ids).toEqual([kept.id]);
    expect(visit.rows([row("other", 30)], visit.retained([{ ...kept, lastEventAt: 50 }]))).toEqual([
      row("other", 30),
      { ...kept, lastEventAt: 50 },
    ]);
  });

  it("forgets every placement when the visit restarts", () => {
    const visit = new ActivityVisit();
    visit.remember(row("one", 10));
    visit.forget();

    expect(visit.ids).toEqual([]);
  });
});
