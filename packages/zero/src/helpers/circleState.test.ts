import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Effect } from "effect";
import { createAllDbsLayer, queryRelations, runZQL } from "#__test__/index";
import { builder } from "#builder";
import {
  memberPresence,
  teamHead,
  teamMemberReadState,
  withMemberPresence,
  withReadState,
  withTeamHead,
} from "#helpers/circleState";
import { type PaginationCursor, paginate } from "#helpers/pagination";

const LEGACY_PRESENCE = {
  legacyPresenceOverride: "dnd" as const,
  legacyPresenceOverrideUntil: 1000,
  legacyCustomStatusEmoji: "🌴",
  legacyCustomStatusText: "Away",
  legacyCustomStatusUntil: null,
  legacyInCallSince: 2000,
};

describe("circle state resolvers", () => {
  it("reads the related rows when they exist", () => {
    const head = {
      id: "team-1",
      latestStreamEntryId: "entry-head",
      latestActivityId: null,
      postCount: 3,
      eventCount: 5,
      createdAt: 1,
      updatedAt: 2,
    };
    const readState = {
      id: "membership-1",
      chatReadEntryId: "read-state",
      lastSeenActivityId: null,
      updatedAt: 3,
    };
    const presence = {
      id: "member-1",
      presenceOverride: null,
      presenceOverrideUntil: null,
      customStatusEmoji: null,
      customStatusText: null,
      customStatusUntil: null,
      inCallSince: null,
      updatedAt: 4,
    };

    expect(
      teamHead({
        legacyLatestStreamEntryId: "x",
        legacyLatestActivityId: "y",
        legacyPostCount: 0,
        legacyEventCount: 0,
        head,
      }),
    ).toBe(head);
    expect(
      teamMemberReadState({ legacyChatReadEntryId: "x", legacyLastSeenActivityId: "y", readState }),
    ).toBe(readState);
    expect(memberPresence({ ...LEGACY_PRESENCE, presence })).toBe(presence);
  });

  it("falls back to the legacy columns under their plain names when the rows are missing", () => {
    expect(
      teamHead({
        legacyLatestStreamEntryId: "entry-legacy",
        legacyLatestActivityId: "activity-legacy",
        legacyPostCount: 4,
        legacyEventCount: 6,
        head: undefined,
      }),
    ).toStrictEqual({
      latestStreamEntryId: "entry-legacy",
      latestActivityId: "activity-legacy",
      postCount: 4,
      eventCount: 6,
    });
    expect(
      teamMemberReadState({
        legacyChatReadEntryId: "read-legacy",
        legacyLastSeenActivityId: null,
        readState: null,
      }),
    ).toStrictEqual({ chatReadEntryId: "read-legacy", lastSeenActivityId: null });
    expect(memberPresence({ ...LEGACY_PRESENCE, presence: undefined })).toStrictEqual({
      presenceOverride: "dnd",
      presenceOverrideUntil: 1000,
      customStatusEmoji: "🌴",
      customStatusText: "Away",
      customStatusUntil: null,
      inCallSince: 2000,
    });
  });

  it("relates each row from its owner", () => {
    expect(queryRelations(withTeamHead(builder.team))).toStrictEqual(["team.head"]);
    expect(queryRelations(withReadState(builder.teamMember))).toStrictEqual([
      "teamMember.readState",
    ]);
    expect(queryRelations(withMemberPresence(builder.member))).toStrictEqual(["member.presence"]);
  });
});

interface HeadFixture {
  readonly id: string;
  readonly activeAt?: number;
  readonly createdAt: number;
}

const HEADS: ReadonlyArray<HeadFixture> = [
  { id: "head-gamma", activeAt: Date.UTC(2026, 2, 2), createdAt: Date.UTC(2026, 0, 1) },
  { id: "head-alpha", activeAt: Date.UTC(2026, 2, 3), createdAt: Date.UTC(2026, 0, 1) },
  { id: "head-beta", createdAt: Date.UTC(2026, 0, 1) },
  { id: "head-delta", createdAt: Date.UTC(2026, 1, 1) },
];

const createHeadedCircle = ({ id, activeAt, createdAt }: HeadFixture) =>
  Effect.flatMap(PrismaService, (db) => {
    const latestActivityId = activeAt === undefined ? null : deterministicUlid(activeAt, id);

    return db.team.create({
      data: {
        id,
        name: id,
        slug: id,
        emoji: "🪐",
        orgId: REINTERSECT_ORG_ID,
        createdAt: new Date(createdAt),
        legacyLatestActivityId: latestActivityId,
        head: { create: { latestActivityId, createdAt: new Date(createdAt) } },
      },
    });
  });

const headPage = (start: PaginationCursor, dir: "forward" | "backward") =>
  runZQL(
    paginate(
      builder.teamHead
        .where(
          "id",
          "IN",
          Array.map(HEADS, ({ id }) => id),
        )
        .whereExists("team", (team) => team.where("orgId", "=", REINTERSECT_ORG_ID), {
          flip: true,
        })
        .related("team"),
      { limit: 2, dir, start, orderBy: ["latestActivityId", "createdAt", "id"] },
    ),
  );

describe("team heads as the discover root", () => {
  it.effect(
    "page latest activity first and never-active circles newest first, with cursors from the head row",
    () =>
      Effect.gen(function* () {
        yield* Effect.forEach(HEADS, createHeadedCircle, { discard: true });

        const first = yield* headPage(null, "backward");
        const [, gamma] = first;
        const start = gamma
          ? { id: gamma.id, latestActivityId: gamma.latestActivityId, createdAt: gamma.createdAt }
          : null;
        const second = yield* headPage(start, "backward");
        const back = yield* headPage(start, "forward");

        expect(Array.map(first, ({ id }) => id)).toStrictEqual(["head-alpha", "head-gamma"]);
        expect(Array.map(second, ({ id }) => id)).toStrictEqual(["head-delta", "head-beta"]);
        expect(Array.map(back, ({ id }) => id)).toStrictEqual(["head-alpha"]);
        expect(Array.map(first, ({ team }) => team?.name)).toStrictEqual([
          "head-alpha",
          "head-gamma",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
