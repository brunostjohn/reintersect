import type { ActivityReasonEntry } from "./activity";
import type { ActivityRow } from "./activityRow";
import { describe, expect, it } from "@effect/vitest";
import { legacyActivityColumns, placementOfEntry } from "./activityLegacyColumns";
import { withOpenRequests } from "./activityRow";
import {
  asMirrorJoinRequest,
  isLegacyRequestEntry,
  legacyOpenRequest,
  legacyRequestIdentity,
  settleActivitySources,
  settleLegacyActivityAct,
  undoLegacyActivityDone,
} from "./activityRowLegacy";

const T0 = 1_760_000_000_000;

const SUBJECT = { kind: "conversation", id: "post-1" } as const;

const entry = (overrides: Partial<ActivityReasonEntry>): ActivityReasonEntry => ({
  reason: "inConversation",
  tier: "worthKnowing",
  actorId: "bea",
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
  target: "c-1",
});

const WAITING = entry({
  reason: "waitingOnYou",
  tier: "needsYou",
  sourceKey: "n-waiting",
  at: T0 + 1,
});

const CHATTER = entry({ sourceKey: "n-chatter", at: T0 + 2 });

const rowOf = (reasons: ReadonlyArray<ActivityReasonEntry>): ActivityRow =>
  withOpenRequests(
    {
      id: "row-1",
      memberId: "ada",
      subject: SUBJECT,
      reasons,
      openRequests: [],
      hasOpenRequest: false,
      lastStreamKey: null,
      lastEventAt: T0,
      readThroughKey: null,
      readAt: null,
      unread: true,
      manualUnread: false,
      lastRepliedKey: null,
      snoozedUntil: null,
      deletedAt: null,
      deletedThroughKey: null,
      deleteUndo: null,
      snoozeUntilReply: false,
      unavailableAt: null,
      summaryRevision: 0,
      summaryGenerationCount: 0,
      lastSummaryAt: null,
    },
    reasons.filter(isLegacyRequestEntry).map((reason) => legacyOpenRequest(SUBJECT, reason)),
  );

describe("legacyRequestIdentity", () => {
  it("derives catalogue identities where the reason allows, else one per occurrence", () => {
    const identity = (overrides: Partial<Parameters<typeof legacyRequestIdentity>[0]>) =>
      legacyRequestIdentity({
        subjectKind: "conversation",
        subjectId: "post-1",
        reason: "waitingOnYou",
        target: null,
        sourceKey: "n-1",
        at: T0,
        ...overrides,
      });

    expect(identity({ reason: "callLive", subjectKind: "dm", target: "call-1" })).toBe(
      "call:call-1:join",
    );
    expect(identity({ reason: "callSoon", subjectKind: "call", subjectId: "call-2" })).toBe(
      "call:call-2:join",
    );
    expect(identity({ reason: "promiseOverdue", subjectKind: "promise", subjectId: "p-1" })).toBe(
      "promise:p-1",
    );
    expect(
      identity({ reason: "moveRequested", subjectKind: "moveRequest", subjectId: "m-1" }),
    ).toBe("move:m-1");
    expect(identity({ reason: "mentioned", target: "c-1" })).toBe("mention:c-1");
    expect(identity({ reason: "mentioned" })).toBe("mention:post:post-1");
    expect(identity({})).toBe("legacy:n-1");
    expect(identity({ reason: "callLive", subjectKind: "dm" })).toBe("legacy:n-1");
    expect(identity({ sourceKey: "" })).toBe(`legacy:conversation:post-1:waitingOnYou:${T0}`);
    expect(identity({ sourceKey: "", at: T0 + 1 })).not.toBe(identity({ sourceKey: "" }));
  });
});

describe("settleLegacyActivityAct", () => {
  it("settles only the requests the act clears and reads the row", () => {
    const settled = settleLegacyActivityAct({
      row: rowOf([MENTION, WAITING]),
      act: "markDone",
      now: T0 + 10,
    });
    const replied = settleLegacyActivityAct({
      row: rowOf([MENTION, WAITING]),
      act: "reply",
      now: T0 + 10,
    });

    expect(settled.openRequests.map(({ reason }) => reason)).toEqual(["mentioned", "waitingOnYou"]);
    expect(settled).toMatchObject({ unread: false, readAt: T0 + 10 });
    expect(replied).toMatchObject({ hasOpenRequest: false, unread: false });
    expect(replied.reasons).toHaveLength(2);
  });
});

describe("settleActivitySources", () => {
  it("drops the removed sources and reads the row only once nothing is left", () => {
    const partial = settleActivitySources({
      row: rowOf([MENTION, CHATTER]),
      sourceKeys: ["n-mention"],
      now: T0 + 5,
    });
    const emptied = settleActivitySources({
      row: rowOf([MENTION]),
      sourceKeys: ["n-mention"],
      now: T0 + 5,
    });

    expect(partial).toMatchObject({ unread: true, hasOpenRequest: false });
    expect(partial.reasons.map(({ sourceKey }) => sourceKey)).toEqual(["n-chatter"]);
    expect(emptied).toMatchObject({ unread: false, readAt: T0 + 5, reasons: [] });
  });
});

describe("undoLegacyActivityDone", () => {
  it("restores the requests that done dismissed and leaves an unrelated dismissal", () => {
    const deleted = { ...withOpenRequests(rowOf([MENTION, WAITING]), []), deletedAt: T0 + 10 };
    const undone = undoLegacyActivityDone({
      row: deleted,
      records: [
        { memberId: "ada", requestIdentity: "mention:c-1", kind: "dismissed", at: T0 + 10 },
        { memberId: "ada", requestIdentity: "legacy:n-waiting", kind: "dismissed", at: T0 + 3 },
      ],
    });

    expect(undone.row).toMatchObject({ deletedAt: null, hasOpenRequest: true });
    expect(undone.row.openRequests.map(({ identity }) => identity)).toEqual(["mention:c-1"]);
    expect(undone.removedRecordIdentities).toEqual(["mention:c-1"]);
  });
});

describe("asMirrorJoinRequest", () => {
  it("gives a Connect mirror's Join its mirror identity and leaves other requests alone", () => {
    const join = legacyOpenRequest(
      { kind: "call", id: "mirror-1" },
      entry({ reason: "callLive", tier: "needsYou", target: "mirror-1", verb: "join" }),
    );
    const promise = legacyOpenRequest(
      { kind: "promise", id: "p-1" },
      entry({ reason: "promiseDue", tier: "needsYou" }),
    );

    expect(join.identity).toBe("call:mirror-1:join");
    expect(asMirrorJoinRequest("mirror-1", join).identity).toBe("mirror:mirror-1:join");
    expect(asMirrorJoinRequest("mirror-1", promise)).toBe(promise);
  });
});

describe("legacyActivityColumns", () => {
  it("never shows a settled request's reason as the row's reason", () => {
    const settled = withOpenRequests(rowOf([MENTION, CHATTER]), []);
    const columns = legacyActivityColumns({
      row: settled,
      placement: placementOfEntry(MENTION),
      now: T0,
    });

    expect(columns).toMatchObject({ tier: "worthKnowing", reason: "inConversation", state: "new" });
    expect(columns.sourceKeys).toEqual(["n-mention", "n-chatter"]);
  });

  it("counts only the updates since the member last read the row", () => {
    const row = rowOf([MENTION, CHATTER]);
    const columns = (readAt: number | null) =>
      legacyActivityColumns({
        row: { ...row, readAt },
        placement: placementOfEntry(MENTION),
        now: T0,
      }).newCount;

    expect(columns(null)).toBe(2);
    expect(columns(T0 + 1)).toBe(1);
  });

  it("keeps a reply snooze while the row is not deleted", () => {
    const columns = legacyActivityColumns({
      row: { ...rowOf([MENTION]), snoozeUntilReply: true },
      placement: placementOfEntry(MENTION),
      now: T0,
    });

    expect(columns).toMatchObject({ state: "snoozed", tier: "needsYou", snoozeUntilReply: true });
  });
});
