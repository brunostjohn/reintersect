import type { ActivityDomainAct } from "./activityDomainAct";
import type { ActivityRequestRecord, ActivityRow } from "./activityRow";
import type { ActivityControl } from "./activityRowActs";
import type { ActivityMemberSignal } from "./activitySignal";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  admitActivitySignal,
  isActivityRowVisible,
  leadingActivityReason,
  legacyActivityState,
  legacyActivityTier,
} from "./activityRow";
import {
  applyActivityControl,
  applyActivityDomainAct,
  deleteActivityRows,
  deleteAllActivityRead,
  isActivityRowSnoozeDue,
  markAllActivityRead,
} from "./activityRowActs";

const T0 = 1_760_000_000_000;

const SUBJECT = { kind: "conversation", id: "post-1" } as const;

const KEY_1 = "01JA0000000000000000000001";
const KEY_2 = "01JA0000000000000000000002";
const KEY_3 = "01JA0000000000000000000003";

const progress = (key: string, overrides: Partial<ActivityMemberSignal> = {}) =>
  ({
    kind: "new-post-activity",
    memberId: "ada",
    subject: SUBJECT,
    occurrenceKey: key,
    position: { streamKind: "conversation", streamId: "post-1", key },
    actorId: "bea",
    occurredAt: T0,
    readThroughKey: null,
    repliedThroughKey: null,
    readAt: null,
    repliedAt: null,
    watching: false,
    reason: "inConversation",
    tier: "worthKnowing",
    verb: null,
    target: null,
    request: null,
    ...overrides,
  }) satisfies ActivityMemberSignal;

const mention = (key: string, overrides: Partial<ActivityMemberSignal> = {}) =>
  progress(key, {
    kind: "person-mentioned-in-comment",
    reason: "mentioned",
    tier: "needsYou",
    verb: "reply",
    target: key,
    request: { identity: `mention:${key}`, mode: "conversational" },
    ...overrides,
  });

const approval = (identity: string, overrides: Partial<ActivityMemberSignal> = {}) =>
  progress(identity, {
    kind: "agent-tool-approval",
    subject: { kind: "agentChat", id: "chat-1" },
    position: null,
    reason: "agentApproval",
    tier: "needsYou",
    verb: "approve",
    request: { identity, mode: "exact" },
    ...overrides,
  });

const pollClosed = (occurrenceKey: string, overrides: Partial<ActivityMemberSignal> = {}) =>
  progress(occurrenceKey, { kind: "poll-closed", position: null, reason: "decided", ...overrides });

interface MemberState {
  readonly row: Option.Option<ActivityRow>;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
}

const EMPTY: MemberState = { row: Option.none(), records: [] };

const upsertRecords = (
  records: ReadonlyArray<ActivityRequestRecord>,
  written: ReadonlyArray<ActivityRequestRecord>,
  removed: ReadonlyArray<string> = [],
) =>
  Array.appendAll(
    Array.filter(
      records,
      ({ requestIdentity }) =>
        !(
          Array.contains(removed, requestIdentity) ||
          Array.some(written, (record) => record.requestIdentity === requestIdentity)
        ),
    ),
    written,
  );

const admit = (state: MemberState, signal: ActivityMemberSignal) => {
  const admission = admitActivitySignal({
    signal,
    row: state.row,
    records: state.records,
    rowId: "row-1",
  });

  return { admission, state: { ...state, row: admission.row } };
};

const act = (state: MemberState, domainAct: ActivityDomainAct): MemberState => {
  const transition = applyActivityDomainAct({ act: domainAct, row: state.row });

  return { row: transition.row, records: upsertRecords(state.records, transition.records) };
};

const control = (state: MemberState, activityControl: ActivityControl, now: number) => {
  const transition = applyActivityControl({
    control: activityControl,
    row: Option.getOrThrow(state.row),
    records: state.records,
    now,
  });

  return {
    transition,
    state: {
      row: transition.row,
      records: upsertRecords(state.records, transition.records, transition.removedRecordIdentities),
    },
  };
};

const rowOf = (state: MemberState) => Option.getOrThrow(state.row);

const openIdentities = (state: MemberState) =>
  Array.map(rowOf(state).openRequests, ({ identity }) => identity);

const readThrough = (key: string | null, at: number): ActivityDomainAct => ({
  _tag: "readThrough",
  memberId: "ada",
  subject: SUBJECT,
  position: key === null ? null : { streamKind: "conversation", streamId: "post-1", key },
  at,
});

const replied = (key: string | null, at: number): ActivityDomainAct => ({
  _tag: "replied",
  memberId: "ada",
  subject: SUBJECT,
  position: key === null ? null : { streamKind: "conversation", streamId: "post-1", key },
  at,
});

const opened = (state: MemberState, now: number) => control(state, { _tag: "open" }, now).state;

describe("admitActivitySignal", () => {
  it("creates an unread row for a signal on a new subject", () => {
    const { admission, state } = admit(EMPTY, progress(KEY_1));

    expect(admission.outcome).toBe("applied");
    expect(rowOf(state)).toMatchObject({
      id: "row-1",
      unread: true,
      lastStreamKey: KEY_1,
      lastEventAt: T0,
      hasOpenRequest: false,
      summaryRevision: 1,
    });
  });

  it("makes a read row unread again and bumps it on a new signal", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const read = opened(first.state, T0 + 5);
    const next = admit(read, mention(KEY_2, { occurredAt: T0 + 10 }));

    expect(rowOf(next.state)).toMatchObject({
      unread: true,
      lastStreamKey: KEY_2,
      lastEventAt: T0 + 10,
    });
    expect(Option.getOrThrow(leadingActivityReason(rowOf(next.state))).reason).toBe("mentioned");
    expect(openIdentities(next.state)).toEqual([`mention:${KEY_2}`]);
  });

  it("applies a replayed signal idempotently", () => {
    const first = admit(EMPTY, mention(KEY_1));
    const replay = admit(first.state, mention(KEY_1));

    expect(rowOf(replay.state)).toEqual(rowOf(first.state));
  });

  it("counts a stream key at or below the read snapshot as already read", () => {
    const { admission, state } = admit(EMPTY, progress(KEY_1, { readThroughKey: KEY_2 }));

    expect(admission.outcome).toBe("alreadyRead");
    expect(rowOf(state)).toMatchObject({ unread: false, lastStreamKey: KEY_1 });
  });

  it("counts a discrete occurrence at or before the row's readAt as already read", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const read = opened(first.state, T0 + 5);
    const late = admit(read, pollClosed("poll:1:1", { occurredAt: T0 + 4 }));

    expect(late.admission.outcome).toBe("alreadyRead");
    expect(rowOf(late.state).unread).toBe(false);
  });

  it("keeps the row read for a watching member without advancing readThroughKey", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const read = opened(first.state, T0 + 5);
    const watched = admit(read, progress(KEY_2, { watching: true, occurredAt: T0 + 6 }));

    expect(rowOf(watched.state)).toMatchObject({
      unread: false,
      readThroughKey: KEY_1,
      lastStreamKey: KEY_2,
    });
  });

  it("recomputes unread from the real read position after stale presence", () => {
    const watched = admit(EMPTY, progress(KEY_1, { watching: true }));
    const later = admit(watched.state, progress(KEY_2));
    const coveredLater = admit(watched.state, progress(KEY_2, { readThroughKey: KEY_2 }));

    expect(rowOf(watched.state).unread).toBe(false);
    expect(rowOf(later.state).unread).toBe(true);
    expect(rowOf(coveredLater.state).unread).toBe(false);
  });

  it("never drops an open request to the reason cap", () => {
    const state = Array.reduce(
      Array.range(1, 12),
      EMPTY,
      (current, index) =>
        admit(current, mention(`01JA00000000000000000000${String(index).padStart(2, "0")}`)).state,
    );

    expect(rowOf(state).reasons.length).toBeLessThanOrEqual(8);
    expect(rowOf(state).openRequests).toHaveLength(12);
  });
});

describe("activity row read state", () => {
  it("marks the row read on open and resets reasons and the summary budget", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const second = admit(first.state, mention(KEY_2, { occurredAt: T0 + 1 }));
    const withBudget = {
      ...second.state,
      row: Option.map(second.state.row, (row) => ({
        ...row,
        summaryGenerationCount: 3,
        lastSummaryAt: T0 + 2,
      })),
    };
    const read = opened(withBudget, T0 + 5);

    expect(rowOf(read)).toMatchObject({
      unread: false,
      readAt: T0 + 5,
      readThroughKey: KEY_2,
      summaryGenerationCount: 0,
      lastSummaryAt: null,
    });
    expect(Array.map(rowOf(read).reasons, ({ sourceKey }) => sourceKey)).toEqual([KEY_2]);
    expect(openIdentities(read)).toEqual([`mention:${KEY_2}`]);
  });

  it("resets the summary budget when a read elsewhere covers the row", () => {
    const first = admit(EMPTY, progress(KEY_1)).state;
    const withBudget = {
      ...first,
      row: Option.map(first.row, (row) => ({
        ...row,
        summaryGenerationCount: 5,
        lastSummaryAt: T0 + 2,
      })),
    };

    expect(rowOf(act(withBudget, readThrough(KEY_1, T0 + 5)))).toMatchObject({
      unread: false,
      summaryGenerationCount: 0,
      lastSummaryAt: null,
    });
  });

  it("keeps a partially read row unread", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const second = admit(first.state, progress(KEY_3));
    const partial = act(second.state, readThrough(KEY_2, T0 + 5));

    expect(rowOf(partial)).toMatchObject({ unread: true, readThroughKey: KEY_2 });
  });

  it("marks the row read once readThrough reaches lastStreamKey", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const read = act(first.state, readThrough(KEY_1, T0 + 5));

    expect(rowOf(read)).toMatchObject({ unread: false, readAt: T0 + 5 });
  });

  it("advances readThroughKey to lastStreamKey when a positionless readThrough covers the row", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const read = act(first.state, readThrough(null, T0 + 5));
    const retried = admit(read, progress(KEY_1));

    expect(rowOf(read)).toMatchObject({ unread: false, readThroughKey: KEY_1 });
    expect(retried.admission.outcome).toBe("replayed");
    expect(rowOf(retried.state)).toEqual(rowOf(read));
  });

  it("keeps a manually unread row unread through readThrough until it is opened again", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const read = opened(first.state, T0 + 5);
    const unread = control(read, { _tag: "markUnread" }, T0 + 6).state;
    const watermark = act(unread, readThrough(KEY_2, T0 + 7));
    const reopened = opened(watermark, T0 + 8);

    expect(rowOf(watermark)).toMatchObject({ unread: true, manualUnread: true });
    expect(rowOf(reopened)).toMatchObject({ unread: false, manualUnread: false });
  });

  it("lets the server's readAt replace a skewed client value", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const client = opened(first.state, T0 + 60_000);
    const server = opened(client, T0 + 5);

    expect(rowOf(client).readAt).toBe(T0 + 60_000);
    expect(rowOf(server).readAt).toBe(T0 + 5);
  });
});

describe("activity row discrete events on a read stream", () => {
  const readStream = () => act(admit(EMPTY, progress(KEY_1)).state, readThrough(KEY_1, T0 + 10));

  it("makes the row unread when a discrete event arrives after the read", () => {
    const decided = admit(readStream(), pollClosed("poll:1:1", { occurredAt: T0 + 20 }));

    expect(decided.admission.outcome).toBe("applied");
    expect(rowOf(decided.state).unread).toBe(true);
  });

  it("keeps it read when the discrete event happened before the read", () => {
    const decided = admit(readStream(), pollClosed("poll:1:1", { occurredAt: T0 + 5 }));

    expect(decided.admission.outcome).toBe("alreadyRead");
    expect(rowOf(decided.state).unread).toBe(false);
  });

  it("keeps the discrete event unread through a replayed stream signal", () => {
    const decided = admit(readStream(), pollClosed("poll:1:1", { occurredAt: T0 + 20 })).state;
    const replayed = admit(decided, progress(KEY_1, { readThroughKey: KEY_1, readAt: T0 + 10 }));

    expect(rowOf(replayed.state).unread).toBe(true);
  });

  it("reads it once the member reads the stream again", () => {
    const decided = admit(readStream(), pollClosed("poll:1:1", { occurredAt: T0 + 20 })).state;

    expect(rowOf(act(decided, readThrough(KEY_1, T0 + 30))).unread).toBe(false);
  });
});

describe("activity row retried occurrences", () => {
  const ringing = (occurredAt: number) =>
    pollClosed("call:1:ringing", {
      occurredAt,
      request: { identity: "call:1:join", mode: "exact" },
    });

  it("leaves an opened row read when a retry carries a later time", () => {
    const read = opened(admit(EMPTY, ringing(T0)).state, T0 + 10);
    const retried = admit(read, ringing(T0 + 60_000));

    expect(retried.admission).toMatchObject({ outcome: "replayed", request: "none" });
    expect(rowOf(retried.state)).toEqual(rowOf(read));
  });

  it("leaves an opened row read when a settled ask retries after open dropped its reason", () => {
    const recap = (occurredAt: number) =>
      pollClosed("call:1:recap", {
        occurredAt,
        request: { identity: "call:1:recap", mode: "exact" },
      });
    const asked = admit(
      admit(EMPTY, recap(T0)).state,
      pollClosed("call:1:summary:1", {
        occurredAt: T0 + 1,
      }),
    ).state;
    const settled = act(asked, {
      _tag: "requestResolved",
      memberId: "ada",
      subject: SUBJECT,
      requestIdentity: "call:1:recap",
      at: T0 + 2,
    });
    const read = opened(settled, T0 + 3);
    const retried = admit(read, recap(T0 + 60_000));

    expect(rowOf(read).reasons.map(({ sourceKey }) => sourceKey)).toEqual(["call:1:summary:1"]);
    expect(retried.admission).toMatchObject({ outcome: "replayed", request: "none" });
    expect(rowOf(retried.state)).toEqual(rowOf(read));
  });

  it("leaves a deleted row deleted when a retry carries a later time", () => {
    const removed = control(admit(EMPTY, ringing(T0)).state, { _tag: "delete" }, T0 + 10).state;
    const retried = admit(removed, ringing(T0 + 60_000));

    expect(retried.admission.outcome).toBe("replayed");
    expect(rowOf(retried.state).deletedAt).toBe(T0 + 10);
  });
});

describe("activity row requests", () => {
  it("settles a pending conversational request on reply without hiding the row", () => {
    const asked = admit(EMPTY, mention(KEY_1));
    const answered = act(asked.state, replied(KEY_2, T0 + 5));

    expect(openIdentities(answered)).toEqual([]);
    expect(rowOf(answered)).toMatchObject({
      hasOpenRequest: false,
      unread: true,
      lastRepliedKey: KEY_2,
      deletedAt: null,
    });
  });

  it("keeps a request from after the reply's position open", () => {
    const asked = admit(EMPTY, mention(KEY_3));
    const answered = act(asked.state, replied(KEY_2, T0 + 5));

    expect(openIdentities(answered)).toEqual([`mention:${KEY_3}`]);
  });

  it("does not settle an explicit approval through a generic reply", () => {
    const asked = admit(EMPTY, approval("toolCall:m-1:t-1"));
    const answered = act(asked.state, replied(null, T0 + 5));

    expect(openIdentities(answered)).toEqual(["toolCall:m-1:t-1"]);
  });

  it("settles an exact request through its action and records it", () => {
    const asked = admit(EMPTY, approval("toolCall:m-1:t-1"));
    const resolved = act(asked.state, {
      _tag: "requestResolved",
      memberId: "ada",
      subject: { kind: "agentChat", id: "chat-1" },
      requestIdentity: "toolCall:m-1:t-1",
      at: T0 + 5,
    });

    expect(openIdentities(resolved)).toEqual([]);
    expect(resolved.records).toEqual([
      { memberId: "ada", requestIdentity: "toolCall:m-1:t-1", kind: "settled", at: T0 + 5 },
    ]);
  });

  it("settles a migrated request of the same family through a typed exact act", () => {
    const migrated = (identity: string, reason: ActivityMemberSignal["reason"]) =>
      approval(identity, { occurrenceKey: identity, reason });
    const asked = admit(
      admit(EMPTY, migrated("legacy:notification-1", "agentApproval")).state,
      migrated("legacy:notification-2", "agentChanges"),
    );
    const resolved = act(asked.state, {
      _tag: "requestResolved",
      memberId: "ada",
      subject: { kind: "agentChat", id: "chat-1" },
      requestIdentity: "toolCall:m-1:t-1",
      at: T0 + 5,
    });

    expect(openIdentities(resolved)).toEqual(["legacy:notification-2"]);
  });

  it("records a settlement that lands before any row and admits the request settled", () => {
    const settled = act(EMPTY, {
      _tag: "requestCancelled",
      memberId: "ada",
      subject: { kind: "call", id: "c-1" },
      requestIdentity: "call:c-1:join",
      at: T0,
    });
    const late = admit(settled, approval("call:c-1:join", { occurrenceKey: "call:c-1:ringing" }));

    expect(Option.isNone(settled.row)).toBe(true);
    expect(late.admission.request).toBe("settledOnArrival");
    expect(rowOf(late.state).hasOpenRequest).toBe(false);
  });

  it("admits a delayed request settled when the member replied before the row existed", () => {
    const stream = admit(EMPTY, mention(KEY_1, { repliedThroughKey: KEY_2 }));
    const discrete = admit(
      EMPTY,
      progress("mention:post:p-1", {
        kind: "person-mentioned-in-post",
        position: null,
        reason: "mentioned",
        tier: "needsYou",
        request: { identity: "mention:post:p-1", mode: "conversational" },
        repliedAt: T0 + 1,
      }),
    );

    expect(stream.admission.request).toBe("settledOnArrival");
    expect(rowOf(stream.state).hasOpenRequest).toBe(false);
    expect(discrete.admission.request).toBe("settledOnArrival");
  });

  it("admits a conversational request at or below lastRepliedKey settled", () => {
    const first = admit(EMPTY, progress(KEY_1));
    const answered = act(first.state, replied(KEY_3, T0 + 5));
    const late = admit(answered, mention(KEY_2));

    expect(late.admission.request).toBe("settledOnArrival");
  });
});

describe("activity row snooze", () => {
  const snoozed = () => {
    const first = admit(EMPTY, progress(KEY_1));

    return control(first.state, { _tag: "snooze", until: T0 + 100 }, T0 + 1).state;
  };

  it("keeps the row hidden on an ordinary signal", () => {
    const held = admit(snoozed(), progress(KEY_2));

    expect(rowOf(held.state).snoozedUntil).toBe(T0 + 100);
    expect(legacyActivityState(rowOf(held.state), T0 + 2)).toBe("snoozed");
    expect(held.admission.wokeSnooze).toBe(false);
  });

  it("wakes on a new direct mention", () => {
    const woken = admit(snoozed(), mention(KEY_2));

    expect(woken.admission.wokeSnooze).toBe(true);
    expect(rowOf(woken.state).snoozedUntil).toBeNull();
  });

  it("is due at expiry and wakes through the wake control", () => {
    const state = snoozed();
    const woken = control(state, { _tag: "wake" }, T0 + 100).state;

    expect(isActivityRowSnoozeDue(rowOf(state), T0 + 99)).toBe(false);
    expect(isActivityRowSnoozeDue(rowOf(state), T0 + 100)).toBe(true);
    expect(rowOf(woken).snoozedUntil).toBeNull();
  });
});

describe("activity row deletion", () => {
  const deleted = () => {
    const asked = admit(EMPTY, mention(KEY_1));

    return control(asked.state, { _tag: "delete" }, T0 + 10);
  };

  it("hides the row and dismisses its open requests", () => {
    const { state, transition } = deleted();

    expect(rowOf(state)).toMatchObject({ deletedAt: T0 + 10, deletedThroughKey: KEY_1 });
    expect(openIdentities(state)).toEqual([]);
    expect(transition.records).toEqual([
      { memberId: "ada", requestIdentity: `mention:${KEY_1}`, kind: "dismissed", at: T0 + 10 },
    ]);
    expect(legacyActivityState(rowOf(state), T0 + 11)).toBe("done");
  });

  it("stays hidden on a replayed occurrence or request", () => {
    const { state } = deleted();
    const replay = admit(state, mention(KEY_1));
    const discrete = admit(state, pollClosed("poll:1:1", { occurredAt: T0 + 9 }));

    expect(replay.admission.outcome).toBe("belowDeleteBoundary");
    expect(rowOf(replay.state).deletedAt).toBe(T0 + 10);
    expect(discrete.admission.outcome).toBe("belowDeleteBoundary");
  });

  it("reappears on a new occurrence while the old request stays dismissed", () => {
    const { state } = deleted();
    const fresh = admit(state, progress(KEY_2, { occurredAt: T0 + 20 }));
    const retried = admit(
      fresh.state,
      mention(KEY_3, { request: { identity: `mention:${KEY_1}`, mode: "conversational" } }),
    );

    expect(rowOf(fresh.state)).toMatchObject({ deletedAt: null, unread: true });
    expect(retried.admission.request).toBe("settledOnArrival");
    expect(openIdentities(retried.state)).toEqual([]);
  });

  it("restores the row and its Needs you chip on undo", () => {
    const { state, transition } = deleted();
    const restored = control(
      state,
      { _tag: "undo", undo: Option.getOrThrow(transition.undo) },
      T0 + 11,
    );

    expect(rowOf(restored.state)).toMatchObject({
      deletedAt: null,
      deletedThroughKey: null,
      hasOpenRequest: true,
    });
    expect(restored.transition.removedRecordIdentities).toEqual([`mention:${KEY_1}`]);
    expect(restored.state.records).toEqual([]);
  });

  it("does not restore a request that was settled after the delete", () => {
    const { state, transition } = deleted();
    const resolved = act(state, {
      _tag: "requestResolved",
      memberId: "ada",
      subject: SUBJECT,
      requestIdentity: `mention:${KEY_1}`,
      at: T0 + 11,
    });
    const restored = control(
      resolved,
      { _tag: "undo", undo: Option.getOrThrow(transition.undo) },
      T0 + 12,
    );

    expect(rowOf(restored.state).hasOpenRequest).toBe(false);
    expect(restored.transition.removedRecordIdentities).toEqual([]);
  });
});

const undoStoredDelete = (state: MemberState, now: number) => {
  const row = rowOf(state);

  expect(row.deleteUndo).not.toBeNull();

  return control(
    state,
    {
      _tag: "undo",
      undo: {
        _tag: "delete",
        rowId: row.id,
        ...Option.getOrThrow(Option.fromNullable(row.deleteUndo)),
      },
    },
    now,
  );
};

describe("activity row delete undo", () => {
  it("restores every dismissed request when more than the reason cap were open", () => {
    const keys = Array.makeBy(10, (index) => `01JB${String(index).padStart(22, "0")}`);
    const asked = Array.reduce(
      keys,
      EMPTY,
      (state, key, index) => admit(state, mention(key, { occurredAt: T0 + index })).state,
    );
    const removed = control(asked, { _tag: "delete" }, T0 + 100);
    const restored = undoStoredDelete(removed.state, T0 + 101);

    expect(rowOf(asked).reasons.length).toBeLessThan(keys.length);
    expect(removed.transition.records).toHaveLength(keys.length);
    expect(openIdentities(restored.state)).toEqual(Array.map(keys, (key) => `mention:${key}`));
    expect(rowOf(restored.state)).toMatchObject({ deletedAt: null, deleteUndo: null });
    expect(restored.state.records).toEqual([]);
  });

  it("restores the delete boundary from before the latest delete", () => {
    const asked = admit(EMPTY, mention(KEY_1)).state;
    const first = control(asked, { _tag: "delete" }, T0 + 10).state;
    const back = admit(first, progress(KEY_2, { occurredAt: T0 + 20 })).state;
    const second = control(back, { _tag: "delete" }, T0 + 30).state;
    const restored = undoStoredDelete(second, T0 + 31);

    expect(rowOf(second)).toMatchObject({ deletedAt: T0 + 30, deletedThroughKey: KEY_2 });
    expect(rowOf(restored.state)).toMatchObject({ deletedAt: null, deletedThroughKey: KEY_1 });
  });

  it("keeps a replayed occurrence from before the delete out after the row comes back", () => {
    const deleted = control(
      admit(EMPTY, pollClosed("poll:1:1")).state,
      { _tag: "delete" },
      T0 + 10,
    );
    const back = admit(deleted.state, progress(KEY_2, { occurredAt: T0 + 20 })).state;
    const replay = admit(back, pollClosed("poll:1:2", { occurredAt: T0 + 5 }));

    expect(replay.admission.outcome).toBe("alreadyRead");
    expect(Array.map(rowOf(replay.state).reasons, ({ sourceKey }) => sourceKey)).not.toContain(
      "poll:1:2",
    );
  });

  it("does nothing when the row is already deleted", () => {
    const deleted = control(admit(EMPTY, mention(KEY_1)).state, { _tag: "delete" }, T0 + 10);
    const again = control(deleted.state, { _tag: "delete" }, T0 + 20);

    expect(Option.isNone(again.transition.row)).toBe(true);
    expect(again.transition.records).toEqual([]);
  });

  it("still restores the requests after a new signal brought the row back", () => {
    const deleted = control(admit(EMPTY, mention(KEY_1)).state, { _tag: "delete" }, T0 + 10);
    const back = admit(deleted.state, progress(KEY_2, { occurredAt: T0 + 20 })).state;
    const restored = undoStoredDelete(back, T0 + 21);

    expect(rowOf(back).deletedAt).toBeNull();
    expect(openIdentities(restored.state)).toEqual([`mention:${KEY_1}`]);
    expect(rowOf(restored.state)).toMatchObject({
      deletedAt: null,
      unread: true,
      deleteUndo: null,
    });
    expect(restored.state.records).toEqual([]);
  });

  it("never dismisses over a settled record or restores its request", () => {
    const asked = admit(EMPTY, mention(KEY_1)).state;
    const settled: MemberState = {
      ...asked,
      records: [
        { memberId: "ada", requestIdentity: `mention:${KEY_1}`, kind: "settled", at: T0 + 5 },
      ],
    };
    const deleted = control(settled, { _tag: "delete" }, T0 + 10);
    const restored = undoStoredDelete(deleted.state, T0 + 11);

    expect(deleted.transition.records).toEqual([]);
    expect(deleted.state.records).toEqual(settled.records);
    expect(openIdentities(restored.state)).toEqual([]);
  });

  it("dismisses a request two deleted rows share once and restores it with that row", () => {
    const shared = "call:call-1:join";
    const rowFor = (chatId: string, rowId: string) =>
      Option.getOrThrow(
        admitActivitySignal({
          signal: approval(shared, { subject: { kind: "agentChat", id: chatId } }),
          row: Option.none(),
          records: [],
          rowId,
        }).row,
      );
    const transitions = deleteActivityRows({
      rows: [rowFor("chat-1", "row-1"), rowFor("chat-2", "row-2")],
      records: [],
      now: T0 + 10,
    });
    const records = Array.flatMap(transitions, (transition) => transition.records);
    const undoOf = (index: number) => {
      const row = Option.getOrThrow(
        Option.flatMap(Array.get(transitions, index), (deleted) => deleted.row),
      );

      return applyActivityControl({
        control: {
          _tag: "undo",
          undo: {
            _tag: "delete",
            rowId: row.id,
            ...Option.getOrThrow(Option.fromNullable(row.deleteUndo)),
          },
        },
        row,
        records,
        now: T0 + 11,
      });
    };

    expect(records).toEqual([
      { memberId: "ada", requestIdentity: shared, kind: "dismissed", at: T0 + 10 },
    ]);
    expect(undoOf(1).removedRecordIdentities).toEqual([]);
    expect(undoOf(0).removedRecordIdentities).toEqual([shared]);
  });
});

describe("activity row read undo", () => {
  it("brings the row back unread without losing what arrived after the open", () => {
    const first = admit(EMPTY, progress(KEY_1)).state;
    const second = admit(first, progress(KEY_2, { occurredAt: T0 + 1 })).state;
    const openRead = control(second, { _tag: "open" }, T0 + 10);
    const later = admit(openRead.state, progress(KEY_3, { occurredAt: T0 + 20 })).state;
    const undone = control(
      later,
      { _tag: "undo", undo: Option.getOrThrow(openRead.transition.undo) },
      T0 + 21,
    ).state;

    expect(rowOf(undone)).toMatchObject({ unread: true, readAt: null, readThroughKey: null });
    expect(Array.map(rowOf(undone).reasons, ({ sourceKey }) => sourceKey)).toEqual([
      KEY_1,
      KEY_2,
      KEY_3,
    ]);
  });
});

describe("activity row read undo and late signals", () => {
  it("keeps the row unread when a signal from before the open lands after the undo", () => {
    const asked = admit(EMPTY, pollClosed("poll:1:1")).state;
    const openRead = control(asked, { _tag: "open" }, T0 + 10);
    const undone = control(
      openRead.state,
      { _tag: "undo", undo: Option.getOrThrow(openRead.transition.undo) },
      T0 + 11,
    ).state;
    const late = admit(undone, pollClosed("poll:1:2", { occurredAt: T0 + 5 }));

    expect(late.admission.outcome).toBe("applied");
    expect(rowOf(late.state).unread).toBe(true);
  });
});

describe("activity row reply snooze", () => {
  const replySnoozed = (): MemberState => {
    const asked = admit(EMPTY, progress(KEY_1)).state;

    return { ...asked, row: Option.map(asked.row, (row) => ({ ...row, snoozeUntilReply: true })) };
  };

  it("hides the row until someone replies, then wakes it", () => {
    const state = replySnoozed();
    const system = admit(state, progress(KEY_2, { actorId: null }));
    const reply = admit(state, progress(KEY_2));

    expect(isActivityRowVisible(rowOf(state), T0)).toBe(false);
    expect(legacyActivityState(rowOf(state), T0)).toBe("snoozed");
    expect(rowOf(system.state).snoozeUntilReply).toBe(true);
    expect(reply.admission.wokeSnooze).toBe(true);
    expect(rowOf(reply.state).snoozeUntilReply).toBe(false);
    expect(isActivityRowVisible(rowOf(reply.state), T0)).toBe(true);
  });

  it("wakes through the wake control", () => {
    const woken = control(replySnoozed(), { _tag: "wake" }, T0).state;

    expect(rowOf(woken).snoozeUntilReply).toBe(false);
  });
});

describe("activity row read snapshot", () => {
  it("stays read when the signal's read snapshot covers its newest event", () => {
    const first = admit(EMPTY, progress(KEY_1)).state;
    const covered = admit(first, progress(KEY_2, { readThroughKey: KEY_2 })).state;

    expect(rowOf(first).unread).toBe(true);
    expect(rowOf(covered)).toMatchObject({ unread: false, readThroughKey: KEY_2 });
  });

  it("keeps a row the member marked unread", () => {
    const marked = control(admit(EMPTY, progress(KEY_1)).state, { _tag: "markUnread" }, T0).state;
    const covered = admit(marked, progress(KEY_2, { readThroughKey: KEY_2 })).state;

    expect(rowOf(covered).unread).toBe(true);
  });
});

describe("leadingActivityReason", () => {
  it("passes over a reason whose request is settled", () => {
    const asked = admit(EMPTY, mention(KEY_1)).state;
    const chatter = admit(asked, progress(KEY_2, { occurredAt: T0 + 1 })).state;
    const settled = act(chatter, {
      _tag: "requestResolved",
      memberId: "ada",
      subject: SUBJECT,
      requestIdentity: `mention:${KEY_1}`,
      at: T0 + 2,
    });

    expect(Option.map(leadingActivityReason(rowOf(chatter)), ({ reason }) => reason)).toEqual(
      Option.some("mentioned"),
    );
    expect(Option.map(leadingActivityReason(rowOf(settled)), ({ reason }) => reason)).toEqual(
      Option.some("inConversation"),
    );
  });
});

describe("activity row access loss", () => {
  const lost = () => {
    const asked = admit(EMPTY, mention(KEY_1));

    return act(asked.state, { _tag: "accessLost", memberId: "ada", subject: SUBJECT, at: T0 + 10 });
  };

  it("clears requests and adds no content from occurrences before the loss", () => {
    const state = lost();
    const stale = admit(state, progress(KEY_2, { occurredAt: T0 + 9 }));

    expect(rowOf(state)).toMatchObject({ unavailableAt: T0 + 10, hasOpenRequest: false });
    expect(stale.admission.outcome).toBe("unavailable");
    expect(rowOf(stale.state).lastStreamKey).toBe(KEY_1);
  });

  it("admits occurrences after access is regained", () => {
    const regained = admit(lost(), progress(KEY_2, { occurredAt: T0 + 20 }));

    expect(regained.admission.outcome).toBe("applied");
    expect(rowOf(regained.state).unavailableAt).toBeNull();
  });
});

describe("activity acts without a row", () => {
  it("create no row", () => {
    expect(Option.isNone(act(EMPTY, readThrough(KEY_1, T0)).row)).toBe(true);
    expect(Option.isNone(act(EMPTY, replied(KEY_1, T0)).row)).toBe(true);
  });
});

describe("bulk activity actions", () => {
  const rowsOf = () => {
    const unreadRow = rowOf(admit(EMPTY, progress(KEY_1)).state);
    const readRow = { ...rowOf(opened(admit(EMPTY, progress(KEY_1)).state, T0 + 5)), id: "row-2" };
    const readWithRequest = {
      ...rowOf(opened(admit(EMPTY, mention(KEY_1)).state, T0 + 5)),
      id: "row-3",
    };
    const snoozedRow = { ...unreadRow, id: "row-4", snoozedUntil: T0 + 1000 };

    return [unreadRow, readRow, readWithRequest, snoozedRow];
  };

  it("marks every visible unread row read, keeping requests, and undoes exactly that set", () => {
    const rows = rowsOf();
    const result = markAllActivityRead({ rows, now: T0 + 10 });
    const undone = Array.map(result.rows, (row) =>
      applyActivityControl({
        control: {
          _tag: "undo",
          undo: Option.getOrThrow(Array.findFirst(result.undo, ({ rowId }) => rowId === row.id)),
        },
        row,
        records: [],
        now: T0 + 11,
      }),
    );

    expect(result.affected).toBe(1);
    expect(Array.map(result.rows, ({ id, unread }) => ({ id, unread }))).toEqual([
      { id: "row-1", unread: false },
    ]);
    expect(Option.getOrThrow(undone[0]?.row ?? Option.none())).toMatchObject({
      unread: true,
      readAt: null,
    });
  });

  it("deletes read rows, skips rows with open requests, and undoes the deletions", () => {
    const rows = rowsOf();
    const result = deleteAllActivityRead({ rows, records: [], now: T0 + 10 });
    const [deletedRow] = result.rows;
    const restored = applyActivityControl({
      control: { _tag: "undo", undo: Option.getOrThrow(Array.head(result.undo)) },
      row: deletedRow as ActivityRow,
      records: result.records,
      now: T0 + 11,
    });

    expect(result).toMatchObject({ affected: 1, skipped: 1 });
    expect(deletedRow).toMatchObject({ id: "row-2", deletedAt: T0 + 10 });
    expect(Option.getOrThrow(restored.row).deletedAt).toBeNull();
  });
});

describe("legacy columns", () => {
  it("derive tier from open requests and state from read and snooze state", () => {
    const asked = rowOf(admit(EMPTY, mention(KEY_1)).state);
    const read = rowOf(opened(admit(EMPTY, progress(KEY_1)).state, T0 + 5));

    expect(legacyActivityTier(asked)).toBe("needsYou");
    expect(legacyActivityState(asked, T0)).toBe("new");
    expect(legacyActivityTier(read)).toBe("worthKnowing");
    expect(legacyActivityState(read, T0)).toBe("seen");
  });
});
