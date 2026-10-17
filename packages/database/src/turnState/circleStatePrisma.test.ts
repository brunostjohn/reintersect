import { describe, expect, it } from "vitest";
import {
  adjustTeamHeadCountersSql,
  advanceReadStateSql,
  advanceTeamHeadSql,
  chatReadThroughWhere,
  ensureMemberPresenceSql,
  ensureTeamHeadSql,
  ensureTeamMemberReadStateSql,
  type MemberPresenceRow,
  memberPresence,
  presenceOverrideWhere,
  type TeamHeadRow,
  type TeamMemberReadStateRow,
  teamHead,
  teamMemberReadState,
} from "#turnState/circleStatePrisma";

const OVERRIDE_UNTIL = new Date(Date.UTC(2026, 9, 16, 9, 0));

const STATUS_UNTIL = new Date(Date.UTC(2026, 9, 16, 10, 0));

const IN_CALL_SINCE = new Date(Date.UTC(2026, 9, 16, 8, 0));

describe("teamHead", () => {
  const legacy = {
    legacyLatestStreamEntryId: "entry-legacy",
    legacyLatestActivityId: "activity-legacy",
    legacyPostCount: 4,
    legacyEventCount: 6,
  } satisfies Omit<TeamHeadRow, "head">;

  it("reads the head row when it exists", () => {
    const head = {
      latestStreamEntryId: "entry-head",
      latestActivityId: null,
      postCount: 9,
      eventCount: 11,
    };

    expect(teamHead({ ...legacy, head })).toStrictEqual(head);
  });

  it("falls back to the legacy columns and counters when the head row is missing", () => {
    expect(teamHead({ ...legacy, head: null })).toStrictEqual({
      latestStreamEntryId: "entry-legacy",
      latestActivityId: "activity-legacy",
      postCount: 4,
      eventCount: 6,
    });
  });
});

describe("teamMemberReadState", () => {
  const legacy = {
    legacyChatReadEntryId: "read-legacy",
    legacyLastSeenActivityId: null,
  } satisfies Omit<TeamMemberReadStateRow, "readState">;

  it("reads the read-state row when it exists", () => {
    const readState = { chatReadEntryId: "read-state", lastSeenActivityId: "seen-state" };

    expect(teamMemberReadState({ ...legacy, readState })).toStrictEqual(readState);
  });

  it("falls back to the legacy watermarks when the read-state row is missing", () => {
    expect(teamMemberReadState({ ...legacy, readState: null })).toStrictEqual({
      chatReadEntryId: "read-legacy",
      lastSeenActivityId: null,
    });
  });
});

describe("chatReadThroughWhere", () => {
  it("matches the read-state watermark, or the legacy one only without a read-state row", () => {
    expect(chatReadThroughWhere("entry-1")).toStrictEqual({
      OR: [
        { readState: { is: { chatReadEntryId: { gte: "entry-1" } } } },
        { readState: { is: null }, legacyChatReadEntryId: { gte: "entry-1" } },
      ],
    });
  });
});

describe("memberPresence", () => {
  const legacy = {
    legacyPresenceOverride: "dnd",
    legacyPresenceOverrideUntil: OVERRIDE_UNTIL,
    legacyCustomStatusEmoji: "🌴",
    legacyCustomStatusText: "Away",
    legacyCustomStatusUntil: STATUS_UNTIL,
    legacyInCallSince: IN_CALL_SINCE,
  } satisfies Omit<MemberPresenceRow, "presence">;

  it("reads the presence row when it exists", () => {
    const presence = {
      presenceOverride: null,
      presenceOverrideUntil: null,
      customStatusEmoji: null,
      customStatusText: null,
      customStatusUntil: null,
      inCallSince: null,
    };

    expect(memberPresence({ ...legacy, presence })).toStrictEqual(presence);
  });

  it("falls back to the legacy status columns under their plain names", () => {
    expect(memberPresence({ ...legacy, presence: null })).toStrictEqual({
      presenceOverride: "dnd",
      presenceOverrideUntil: OVERRIDE_UNTIL,
      customStatusEmoji: "🌴",
      customStatusText: "Away",
      customStatusUntil: STATUS_UNTIL,
      inCallSince: IN_CALL_SINCE,
    });
  });

  it("matches the legacy override only for members without a presence row", () => {
    expect(presenceOverrideWhere("dnd")).toStrictEqual({
      OR: [
        { presence: { is: { presenceOverride: "dnd" } } },
        { presence: { is: null }, legacyPresenceOverride: "dnd" },
      ],
    });
  });
});

describe("ensure statements", () => {
  it("copies the team's legacy head and createdAt into a missing head row", () => {
    const statement = ensureTeamHeadSql(["team-b", "team-a"]);

    expect(statement.text).toContain("FROM locked\n");
    expect(statement.text).not.toContain("JOIN locked");
    expect(statement.values).toStrictEqual([["team-b", "team-a"]]);
    expect(statement.text).toContain('INSERT INTO "TeamHead"');
    expect(statement.text).toContain('team."latestActivityId", team."postCount"');
    expect(statement.text).toContain('team."eventCount", team."createdAt"');
    expect(statement.text).toContain("FOR NO KEY UPDATE");
    expect(statement.text).toContain('ON CONFLICT ("id") DO NOTHING');
  });

  it("copies the legacy watermarks into a missing read-state row", () => {
    const statement = ensureTeamMemberReadStateSql(["membership-1"]);

    expect(statement.text).toContain("FROM locked\n");
    expect(statement.text).not.toContain("JOIN locked");
    expect(statement.values).toStrictEqual([["membership-1"]]);
    expect(statement.text).toContain('INSERT INTO "TeamMemberReadState"');
    expect(statement.text).toContain(
      'membership."chatReadEntryId", membership."lastSeenActivityId"',
    );
    expect(statement.text).toContain("FOR NO KEY UPDATE");
  });

  it("copies the legacy status columns into a missing presence row", () => {
    const statement = ensureMemberPresenceSql(["member-1"]);

    expect(statement.text).toContain("FROM locked\n");
    expect(statement.text).not.toContain("JOIN locked");
    expect(statement.values).toStrictEqual([["member-1"]]);
    expect(statement.text).toContain('INSERT INTO "MemberPresence"');
    expect(statement.text).toContain('FROM "member" AS member');
    expect(statement.text).toContain('member."inCallSince"');
  });
});

describe("advance statements", () => {
  it("advances only the head columns it is given and skips the write when nothing moves", () => {
    const statement = advanceTeamHeadSql({ teamId: "team-1", streamEntryId: "entry-2" });

    expect(statement.values).toStrictEqual(["entry-2", null, "team-1", "entry-2", null]);
    expect(statement.text).toContain('GREATEST("latestStreamEntryId", $1::text)');
    expect(statement.text).toContain(
      '"latestStreamEntryId" IS DISTINCT FROM GREATEST("latestStreamEntryId", $4::text)',
    );
  });

  it("advances the read watermarks with the same max semantics", () => {
    const statement = advanceReadStateSql({
      teamMemberId: "membership-1",
      lastSeenActivityId: "activity-2",
    });

    expect(statement.values).toStrictEqual([
      null,
      "activity-2",
      "membership-1",
      null,
      "activity-2",
    ]);
    expect(statement.text).toContain('GREATEST("lastSeenActivityId", $2::text)');
  });
});

describe("team head counter statement", () => {
  it("clamps both counters, advances the activity head and skips the write when nothing moves", () => {
    const statement = adjustTeamHeadCountersSql({
      teamId: "team-1",
      postDelta: -1,
      eventDelta: 1,
      activityId: "activity-2",
    });

    expect(statement.values).toStrictEqual([-1, 1, "activity-2", "team-1", -1, 1, "activity-2"]);
    expect(statement.text).toContain('"postCount" = GREATEST(0, "postCount" + $1::int)');
    expect(statement.text).toContain(
      '"latestActivityId" IS DISTINCT FROM GREATEST("latestActivityId", $7::text)',
    );
  });
});
