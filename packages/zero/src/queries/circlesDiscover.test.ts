import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Array, Duration, Effect } from "effect";
import { createAllDbsLayer, queryJoins, queryRelations, runZQL } from "#__test__/index";
import { type CircleDiscoverRow, circleDiscoverQueries } from "#queries/circlesDiscover";
import { getCirclesDiscoverPageQuery } from "#queries/index";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const DAY = Duration.toMillis(Duration.days(1));
const SINCE = Date.UTC(2000, 0, 1);

interface MembershipFixture {
  readonly memberId: string;
  readonly joinedAt?: Date | null;
  readonly disabled?: boolean;
}

interface CircleFixture {
  readonly id: string;
  readonly name: string;
  readonly orgId?: string;
  readonly visibility?: "public" | "private";
  readonly external?: boolean;
  readonly activeAt?: number;
  readonly createdAt?: number;
  readonly memberships: ReadonlyArray<MembershipFixture>;
}

const createCircle = ({
  id,
  name,
  orgId = REINTERSECT_ORG_ID,
  visibility = "public",
  external = false,
  activeAt,
  createdAt = Date.UTC(2026, 0, 1),
  memberships,
}: CircleFixture) =>
  Effect.flatMap(PrismaService, (db) =>
    db.team.create({
      data: {
        id,
        name,
        slug: id,
        emoji: "🪐",
        orgId,
        visibility,
        external,
        createdAt: new Date(createdAt),
        head: {
          create: {
            latestActivityId: activeAt === undefined ? null : deterministicUlid(activeAt, id),
            createdAt: new Date(createdAt),
          },
        },
        teamMembers: {
          create: Array.map(memberships, ({ memberId, joinedAt = null, disabled = false }) => ({
            memberId,
            role: "member" as const,
            joinedAt,
            disabled,
          })),
        },
      },
    }),
  );

const peek = (memberId: string): MembershipFixture => ({ memberId });

const ORBIT_CIRCLES: ReadonlyArray<CircleFixture> = [
  {
    id: "orbit-gamma",
    name: "Orbit Gamma",
    activeAt: Date.UTC(2026, 2, 2),
    memberships: [peek(BRUNO_MEMBER_ID)],
  },
  {
    id: "orbit-alpha",
    name: "Orbit Alpha",
    activeAt: Date.UTC(2026, 2, 3),
    memberships: [peek(BRUNO_MEMBER_ID)],
  },
  { id: "orbit-beta", name: "Orbit Beta", memberships: [peek(BRUNO_MEMBER_ID)] },
  {
    id: "orbit-delta",
    name: "Orbit Delta",
    createdAt: Date.UTC(2026, 1, 1),
    memberships: [peek(BRUNO_MEMBER_ID)],
  },
  {
    id: "orbit-joined",
    name: "Orbit Joined",
    memberships: [{ memberId: BRUNO_MEMBER_ID, joinedAt: new Date(Date.UTC(2026, 0, 1)) }],
  },
  {
    id: "orbit-private",
    name: "Orbit Private",
    visibility: "private",
    memberships: [peek(BRUNO_MEMBER_ID)],
  },
  {
    id: "orbit-external",
    name: "Orbit External",
    external: true,
    memberships: [peek(BRUNO_MEMBER_ID)],
  },
  {
    id: "orbit-removed",
    name: "Orbit Removed",
    memberships: [{ memberId: BRUNO_MEMBER_ID, disabled: true }],
  },
  { id: "orbit-fabia", name: "Orbit Fabia", memberships: [peek(FABIA_MEMBER_ID)] },
];

const createOrbit = Effect.forEach(ORBIT_CIRCLES, createCircle, { discard: true });

type PageArgs = Parameters<typeof circleDiscoverQueries.discoverPage.fn>[0]["args"];

const page = (ctx: typeof bruno, args: Omit<PageArgs, "since">) =>
  runZQL(circleDiscoverQueries.discoverPage.fn({ args: { since: SINCE, ...args }, ctx }));

const all = (ctx: typeof bruno, args: Omit<PageArgs, "since" | "limit" | "dir" | "start"> = {}) =>
  page(ctx, { ...args, limit: 50, dir: "backward", start: null });

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

const startOf = (row: CircleDiscoverRow | undefined) =>
  row ? { id: row.id, latestActivityId: row.latestActivityId, createdAt: row.createdAt } : null;

const ORBIT_BY_ACTIVITY = ["orbit-alpha", "orbit-gamma", "orbit-delta", "orbit-beta"];

describe("circles.discoverPage", () => {
  it.effect(
    "pages the public circles the caller only peeks at, latest activity first, never-active last",
    () =>
      Effect.gen(function* () {
        yield* createOrbit;

        const first = yield* page(bruno, { limit: 2, dir: "backward", start: null });
        const [, gamma] = first;
        const second = yield* page(bruno, { limit: 2, dir: "backward", start: startOf(gamma) });
        const back = yield* page(bruno, { limit: 2, dir: "forward", start: startOf(gamma) });

        expect(ids(first)).toEqual(["orbit-alpha", "orbit-gamma"]);
        expect(ids(second)).toEqual(["orbit-delta", "orbit-beta"]);
        expect(ids(back)).toEqual(["orbit-alpha"]);
        expect(
          Array.map(first, ({ team }) => [
            team?.teamMembers?.memberId,
            team?.teamMembers?.joinedAt,
          ]),
        ).toEqual([
          [BRUNO_MEMBER_ID, null],
          [BRUNO_MEMBER_ID, null],
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves out joined, private, external and removed circles, and other people's peeks",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* createOrbit;

        expect(ids(yield* all(bruno))).toEqual(ORBIT_BY_ACTIVITY);
        expect(ids(yield* all(fabia))).toEqual(["orbit-fabia"]);

        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* all(fabia)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "scopes circles to the caller's workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });

        yield* createOrbit;
        yield* createCircle({
          id: "orbit-sandbox",
          name: "Orbit Sandbox",
          orgId: SANDBOX_ORG_ID,
          memberships: [peek(sandboxMember.id), peek(BRUNO_MEMBER_ID)],
        });

        const sandbox = {
          memberId: sandboxMember.id,
          orgId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        expect(ids(yield* all(sandbox))).toEqual(["orbit-sandbox"]);
        expect(ids(yield* all(bruno))).toEqual(ORBIT_BY_ACTIVITY);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "searches names and drops excluded circles on the server",
    () =>
      Effect.gen(function* () {
        yield* createOrbit;

        expect(ids(yield* all(bruno, { search: "bet" }))).toEqual(["orbit-beta"]);
        expect(ids(yield* all(bruno, { search: "  orbit   GAM " }))).toEqual(["orbit-gamma"]);
        expect(ids(yield* all(bruno, { search: "50%" }))).toEqual([]);
        expect(ids(yield* all(bruno, { excludeTeamIds: ["orbit-alpha"] }))).toEqual([
          "orbit-gamma",
          "orbit-delta",
          "orbit-beta",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "brings each circle's recent participants without the caller",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const now = Date.now();

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { visibility: "public" } });
        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID } },
          data: { joinedAt: null },
        });
        yield* db.conversationCard.upsert({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
          create: {
            id: ALL_HANDS_DISCUSSION_POST_ID,
            teamId: ALL_HANDS_TEAM_ID,
            titleText: "Launch",
          },
          update: {},
        });
        yield* db.conversationMember.createMany({
          data: [
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: FABIA_MEMBER_ID,
              lastMessageAt: new Date(now - DAY),
            },
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: AUSTIN_MEMBER_ID,
              lastMessageAt: new Date(now - 30 * DAY),
            },
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              memberId: BRUNO_MEMBER_ID,
              lastMessageAt: new Date(now),
            },
          ],
        });

        const [allHands] = yield* runZQL(
          circleDiscoverQueries.discoverPage.fn({
            args: { since: now - 14 * DAY, limit: 10, dir: "forward", start: null },
            ctx: bruno,
          }),
        );

        expect(allHands?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(
          Array.map(allHands?.team?.conversationMembers ?? [], ({ memberId }) => memberId),
        ).toEqual([FABIA_MEMBER_ID]);
        expect(allHands?.team?.conversationMembers[0]?.member?.user?.firstName).toBeTruthy();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("circles.discoverRow", () => {
  it.effect(
    "resolves one circle by id inside the same filters",
    () =>
      Effect.gen(function* () {
        yield* createOrbit;

        const row = (
          args: Omit<Parameters<typeof circleDiscoverQueries.discoverRow.fn>[0]["args"], "since">,
        ) =>
          runZQL(
            circleDiscoverQueries.discoverRow.fn({ args: { since: SINCE, ...args }, ctx: bruno }),
          );

        expect((yield* row({ teamId: "orbit-alpha" }))?.team?.name).toBe("Orbit Alpha");
        expect(yield* row({ teamId: "orbit-alpha", search: "bet" })).toBeUndefined();
        expect(
          yield* row({ teamId: "orbit-alpha", excludeTeamIds: ["orbit-alpha"] }),
        ).toBeUndefined();
        expect(yield* row({ teamId: "orbit-joined" })).toBeUndefined();
        expect(yield* row({ teamId: "orbit-fabia" })).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("circles.discover plan", () => {
  it("roots on the team head, filters through a flipped team gate and carries the caller's read state", () => {
    const query = circleDiscoverQueries.discoverPage.fn({
      args: { since: SINCE, search: "orbit", limit: 30, dir: "forward", start: null },
      ctx: bruno,
    });
    const { ast } = asQueryInternals(query);

    expect(ast.table).toBe("teamHead");
    expect(ast.orderBy).toStrictEqual([
      ["latestActivityId", "asc"],
      ["createdAt", "asc"],
      ["id", "asc"],
    ]);
    expect(queryJoins(query).find(({ path }) => path === "teamHead>team")).toMatchObject({
      flip: true,
      scalar: undefined,
    });
    expect(queryRelations(query)).toContain("teamHead.team.teamMembers.readState");
    expect(queryRelations(query)).not.toContain("teamHead.team.head");
  });
});

describe("getCirclesDiscoverPageQuery", () => {
  it("builds one query identity whatever order the caller passes its args in", () => {
    const mounted = getCirclesDiscoverPageQuery({
      search: "orbit",
      since: SINCE,
      dir: "forward",
      limit: 30,
      start: null,
    });
    const prefetched = getCirclesDiscoverPageQuery({
      start: null,
      limit: 30,
      dir: "forward",
      since: SINCE,
      search: "orbit",
    });

    expect(JSON.stringify(prefetched.args)).toBe(JSON.stringify(mounted.args));
  });
});
