import type { ActivityReason, ActivityReasonEntry } from "./activity";
import type { ActivityItemFields } from "./activityItem";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  applyActivityEvent,
  clearActivityOnAct,
  isSnoozeDue,
  markActivityDone,
  markActivitySeen,
  removeActivityReasons,
  removeActivitySources,
  shouldWakeSnoozed,
  snoozeActivity,
  undoActivityDone,
  unsnoozeActivity,
} from "./activityItem";

const T0 = 1_760_000_000_000;

const entry = (overrides: Partial<ActivityReasonEntry>): ActivityReasonEntry => ({
  reason: "inConversation",
  tier: "worthKnowing",
  actorId: "ada",
  at: T0,
  sourceKey: "n-1",
  target: null,
  verb: null,
  ...overrides,
});

const MENTION = entry({
  reason: "mentioned",
  tier: "needsYou",
  sourceKey: "n-mention",
  target: "m-1",
  verb: "reply",
});

const WAITING = entry({
  reason: "waitingOnYou",
  tier: "needsYou",
  sourceKey: "n-waiting",
  at: T0 + 1000,
  target: "m-2",
  verb: "answer",
});

const CHATTER = entry({ sourceKey: "n-chatter", at: T0 + 2000 });

const record = (existing: Option.Option<ActivityItemFields>, next: ActivityReasonEntry) =>
  applyActivityEvent({ existing, entry: next, now: next.at });

const fresh = (first: ActivityReasonEntry) => record(Option.none(), first);

const AGENT_REQUEST_REASONS: ReadonlyArray<ActivityReason> = [
  "agentQuestion",
  "agentNeedsInput",
  "agentApproval",
];

describe("applyActivityEvent", () => {
  it("starts a fresh item as new with the event's placement", () => {
    const item = fresh(MENTION);

    expect(item).toMatchObject({
      tier: "needsYou",
      reason: "mentioned",
      reasonActorId: "ada",
      primaryVerb: "reply",
      target: "m-1",
      state: "new",
      newCount: 1,
      sourceKeys: ["n-mention"],
    });
  });

  it("promotes a worth-knowing item to needs you in place", () => {
    const item = record(Option.some(fresh(CHATTER)), { ...MENTION, at: T0 + 3000 });

    expect(item.tier).toBe("needsYou");
    expect(item.reason).toBe("mentioned");
    expect(item.reasons).toHaveLength(2);
  });

  it("keeps the needs-you reason when chatter arrives, but marks the item unread", () => {
    const seen = markActivitySeen(fresh(WAITING), T0 + 1500);
    const item = record(Option.some(seen), CHATTER);

    expect(item.tier).toBe("needsYou");
    expect(item.reason).toBe("waitingOnYou");
    expect(item.state).toBe("new");
    expect(item.newCount).toBe(1);
    expect(item.lastEventAt).toBe(CHATTER.at);
  });

  it("prefers the newest needs-you reason when two are live", () => {
    const item = record(Option.some(fresh(MENTION)), WAITING);

    expect(item.reason).toBe("waitingOnYou");
    expect(item.target).toBe("m-2");
  });

  it("pins a live call above a newer needs-you reason", () => {
    const live = entry({ reason: "callLive", tier: "needsYou", sourceKey: "n-call", at: T0 });
    const item = record(Option.some(fresh(live)), WAITING);

    expect(item.reason).toBe("callLive");
    expect(item.urgency).toBe(2);
  });

  it("replaces an entry from the same source instead of stacking it", () => {
    const first = fresh(entry({ sourceKey: "direct:ada", reason: "direct", tier: "needsYou" }));
    const item = record(
      Option.some(first),
      entry({ sourceKey: "direct:ada", reason: "direct", tier: "needsYou", at: T0 + 5000 }),
    );

    expect(item.reasons).toHaveLength(1);
    expect(item.reasonAt).toBe(T0 + 5000);
  });

  it("reopens a done item with only the events that came after Done", () => {
    const done = markActivityDone(fresh(WAITING), T0 + 1500);
    const item = record(Option.some(done), CHATTER);

    expect(item.state).toBe("new");
    expect(item.tier).toBe("worthKnowing");
    expect(item.reason).toBe("inConversation");
    expect(item.newCount).toBe(1);
  });

  it("caps the reasons it keeps and drops the weakest first", () => {
    const item = Array.from({ length: 12 }, (_, index) =>
      entry({ sourceKey: `n-${index}`, at: T0 + index }),
    ).reduce((current, next) => record(Option.some(current), next), fresh(MENTION));

    expect(item.reasons).toHaveLength(8);
    expect(item.sourceKeys).toContain("n-mention");
    expect(item.sourceKeys).not.toContain("n-0");
  });
});

describe("snoozed items", () => {
  const snoozed = snoozeActivity(fresh(WAITING), { until: T0 + 60_000, untilReply: false });

  it.each([
    { name: "a new mention", next: { ...MENTION, at: T0 + 2000 }, wakes: true },
    {
      name: "a repeat of the snoozed reason",
      next: { ...WAITING, sourceKey: "n-waiting-2", at: T0 + 2000 },
      wakes: false,
    },
    { name: "plain chatter", next: CHATTER, wakes: false },
    {
      name: "a different needs-you reason",
      next: entry({ reason: "repliedToYou", tier: "needsYou", sourceKey: "n-r", at: T0 + 3 }),
      wakes: true,
    },
  ])("wakes on $name: $wakes", ({ next, wakes }) => {
    expect(shouldWakeSnoozed(snoozed, next)).toBe(wakes);
    expect(record(Option.some(snoozed), next).state).toBe(wakes ? "new" : "snoozed");
  });

  it("wakes on any message from someone else when snoozed until reply", () => {
    const untilReply = snoozeActivity(fresh(WAITING), { until: null, untilReply: true });

    expect(record(Option.some(untilReply), CHATTER).state).toBe("new");
  });

  it("is due once its time has passed", () => {
    expect(isSnoozeDue(snoozed, T0 + 59_999)).toBe(false);
    expect(isSnoozeDue(snoozed, T0 + 60_000)).toBe(true);
  });

  it("unsnoozes back to unread", () => {
    expect(unsnoozeActivity(snoozed)).toMatchObject({
      state: "new",
      snoozedUntil: null,
      snoozedReason: null,
    });
  });
});

describe("clearing", () => {
  it("drops to worth knowing when someone else resolves the needs-you reason", () => {
    const item = record(Option.some(fresh(CHATTER)), WAITING);
    const cleared = removeActivitySources({
      existing: item,
      sourceKeys: ["n-waiting"],
      now: T0 + 9000,
    });

    expect(cleared.state).toBe("new");
    expect(cleared.tier).toBe("worthKnowing");
    expect(cleared.reason).toBe("inConversation");
  });

  it("is done when nothing live remains after a removal", () => {
    const cleared = removeActivitySources({
      existing: fresh(WAITING),
      sourceKeys: ["n-waiting"],
      now: T0 + 9000,
    });

    expect(cleared.state).toBe("done");
    expect(cleared.doneAt).toBe(T0 + 9000);
  });

  it("is done after a reply even with chatter on it", () => {
    const item = record(Option.some(fresh(CHATTER)), WAITING);
    const replied = clearActivityOnAct({ existing: item, act: "reply", now: T0 + 9000 });

    expect(replied.state).toBe("done");
  });

  it("stays in Needs you when the act doesn't cover every live reason", () => {
    const approval = entry({
      reason: "agentApproval",
      tier: "needsYou",
      sourceKey: "n-approval",
      verb: "approve",
    });
    const item = record(Option.some(fresh(approval)), {
      ...entry({ reason: "agentQuestion", tier: "needsYou", sourceKey: "n-q" }),
      at: T0 + 1,
    });
    const answered = clearActivityOnAct({ existing: item, act: "reply", now: T0 + 9000 });

    expect(answered.state).toBe("new");
    expect(answered.reason).toBe("agentApproval");
  });

  it("drops a resolved agent question but keeps the member's own share", () => {
    const shared = entry({ reason: "agentShared", sourceKey: "n-shared", verb: "openChat" });
    const needsInput = entry({
      reason: "agentNeedsInput",
      tier: "needsYou",
      sourceKey: "n-input",
      at: T0 + 1,
      verb: "answer",
    });
    const cleared = removeActivityReasons({
      existing: record(Option.some(fresh(shared)), needsInput),
      reasons: AGENT_REQUEST_REASONS,
      now: T0 + 9000,
    });

    expect(cleared).toMatchObject({
      state: "new",
      tier: "worthKnowing",
      reason: "agentShared",
      sourceKeys: ["n-shared"],
    });
  });

  it("is done when the resolved agent question was all it held", () => {
    const question = entry({ reason: "agentQuestion", tier: "needsYou", sourceKey: "n-q" });
    const cleared = removeActivityReasons({
      existing: fresh(question),
      reasons: AGENT_REQUEST_REASONS,
      now: T0 + 9000,
    });

    expect(cleared).toMatchObject({ state: "done", doneAt: T0 + 9000 });
  });

  it("undoes Done back to its earlier placement", () => {
    const done = markActivityDone(markActivitySeen(fresh(WAITING), T0 + 1100), T0 + 1500);

    expect(undoActivityDone(done)).toMatchObject({
      state: "seen",
      doneAt: null,
      reason: "waitingOnYou",
    });
  });
});
