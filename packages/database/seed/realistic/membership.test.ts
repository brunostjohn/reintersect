import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { Array, Duration, HashMap, Option, Order, Record } from "effect";
import { describe, expect, it } from "vitest";
import { defaultProfile } from "./profile";
import { buildWorkspace } from "./workspace";

const NOW_MS = Date.UTC(2026, 9, 11, 14, 0, 0);

const FADE_AFTER_MS = Duration.toMillis(Duration.days(30));

const workspace = buildWorkspace(defaultProfile(), NOW_MS);

const teamIdOf = (name: string) =>
  Option.getOrThrow(Array.findFirst(workspace.teams, (team) => team.name === name)).id;

const brunoIn = (name: string) =>
  Option.getOrThrow(
    Array.findFirst(
      workspace.teamMembers,
      ({ teamId, memberId }) => teamId === teamIdOf(name) && memberId === BRUNO_MEMBER_ID,
    ),
  );

const timeOf = (value: Date | string | null | undefined) => new Date(value ?? 0).getTime();

const authored = HashMap.fromIterable(
  Array.map(
    Record.toEntries(
      Array.groupBy(workspace.comments, ({ teamId, authorId }) => `${teamId}:${authorId}`),
    ),
    ([key, comments]) => [key, Array.map(comments, ({ createdAt }) => timeOf(createdAt))] as const,
  ),
);

const ownTimes = (teamId: string, memberId: string) =>
  Option.getOrElse(HashMap.get(authored, `${teamId}:${memberId}`), () => []);

describe("circle memberships", () => {
  it("makes General everyone's circle and Product a circle new members join", () => {
    const policies = Record.fromEntries(
      Array.map(workspace.teams, ({ name, joinPolicy }) => [name, joinPolicy] as const),
    );

    expect(policies.General).toBe("everyone");
    expect(policies.Product).toBe("default");
    expect(Array.filter(Record.values(policies), (policy) => policy === "everyone").length).toBe(1);
    expect(
      Array.every(
        Array.filter(workspace.teamMembers, ({ teamId }) => teamId === teamIdOf("General")),
        ({ joinedAt }) => joinedAt !== null,
      ),
    ).toBe(true);
  });

  it("pins three of Bruno's circles with the mutator's fractional keys", () => {
    expect(brunoIn("Launch").pinPosition).toBe("a0");
    expect(brunoIn("Engineering").pinPosition).toBe("a1");
    expect(brunoIn("Platform").pinPosition).toBe("a2");
    expect(
      Array.filter(
        workspace.teamMembers,
        ({ memberId, pinPosition }) => memberId === BRUNO_MEMBER_ID && pinPosition !== null,
      ).length,
    ).toBe(3);
  });

  it("lets Bruno peek at one public circle he never joined", () => {
    const peek = brunoIn("Design and product");
    const team = Option.getOrThrow(
      Array.findFirst(workspace.teams, ({ id }) => id === peek.teamId),
    );

    expect(team.visibility).toBe("public");
    expect(peek.joinedAt).toBeNull();
    expect(peek.pinPosition).toBeNull();
    expect(peek.role).toBe("member");
    expect(ownTimes(peek.teamId, BRUNO_MEMBER_ID)).toEqual([]);
  });

  it("fades two circles Bruno drifted from and keeps several visited today", () => {
    const waitingTeams = Array.filterMap(workspace.conversationMembers, (row) =>
      row.memberId === BRUNO_MEMBER_ID && row.waitingOn ? Option.some(row.teamId) : Option.none(),
    );
    const joined = Array.filter(
      workspace.teamMembers,
      ({ memberId, joinedAt }) => memberId === BRUNO_MEMBER_ID && joinedAt !== null,
    );
    const faded = Array.filter(
      joined,
      (row) =>
        row.pinPosition === null &&
        !waitingTeams.includes(row.teamId) &&
        NOW_MS - timeOf(row.lastVisitedAt ?? row.joinedAt) > FADE_AFTER_MS,
    );
    const today = Array.filter(
      joined,
      ({ lastVisitedAt }) => NOW_MS - timeOf(lastVisitedAt) < Duration.toMillis(Duration.days(1)),
    );

    expect(Array.map(faded, ({ teamId }) => teamId).sort()).toEqual(
      [teamIdOf("Growth"), teamIdOf("Ops")].sort(),
    );
    expect(today.length).toBeGreaterThanOrEqual(4);
  });

  it("dates joins and visits after the messages people sent", () => {
    for (const row of workspace.teamMembers) {
      const times = ownTimes(row.teamId, row.memberId);

      expect(timeOf(row.lastVisitedAt)).toBeLessThanOrEqual(NOW_MS);

      if (Array.isNonEmptyReadonlyArray(times)) {
        expect(row.joinedAt).not.toBeNull();
        expect(timeOf(row.joinedAt)).toBeLessThanOrEqual(Array.min(times, Order.number));
        expect(timeOf(row.lastVisitedAt)).toBeGreaterThanOrEqual(Array.max(times, Order.number));
      }
    }
  });

  it("reads every circle up to the member's last visit", () => {
    const entryTimes = HashMap.fromIterable(
      Array.map(workspace.entries, ({ id, createdAt }) => [id, timeOf(createdAt)] as const),
    );

    const chatReadOf = HashMap.fromIterable(
      Array.map(
        workspace.teamMemberReadStates,
        ({ id, chatReadEntryId }) => [id, chatReadEntryId] as const,
      ),
    );

    for (const row of workspace.teamMembers) {
      expect(HashMap.has(chatReadOf, row.id)).toBe(true);

      const chatReadEntryId = Option.getOrNull(HashMap.get(chatReadOf, row.id));

      if (row.lastVisitedAt === null) expect(chatReadEntryId).toBeNull();
      if (chatReadEntryId === null) continue;

      expect(
        Option.exists(
          HashMap.get(entryTimes, chatReadEntryId),
          (at) => at <= timeOf(row.lastVisitedAt),
        ),
      ).toBe(true);
    }
  });
});
