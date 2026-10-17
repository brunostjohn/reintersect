import { describe, expect, it } from "@effect/vitest";
import {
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
import { Array, Effect, Order } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { circleQueries } from "#queries/circles";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const JOINED_ORDER = [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID, FABIA_MEMBER_ID];

const joinNewestFirst = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    JOINED_ORDER,
    (memberId, index) =>
      db.teamMember.update({
        where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId } },
        data: { joinedAt: new Date(Date.UTC(2400 - index, 0, 1)) },
      }),
    { discard: true },
  );
});

type PageArgs = Parameters<typeof circleQueries.memberPage.fn>[0]["args"];

const page = (
  ctx: typeof bruno,
  args: Omit<PageArgs, "circleSlug" | "dir"> & { circleSlug?: string },
) =>
  runZQL(
    circleQueries.memberPage.fn({
      args: { circleSlug: "all-hands", dir: "backward", ...args },
      ctx,
    }),
  );

interface JoinedRow {
  readonly id: string;
  readonly joinedAt: number | null;
}

const memberIds = (rows: ReadonlyArray<{ readonly memberId: string }>) =>
  rows.map(({ memberId }) => memberId);

describe("circles.memberPage", () => {
  it.effect(
    "pages joined members newest joined first and resumes from the last row",
    () =>
      Effect.gen(function* () {
        yield* joinNewestFirst;

        const first = yield* page(fabia, { limit: 2, start: null });
        const [, last] = first;
        const second = yield* page(fabia, {
          limit: 2,
          start: last?.joinedAt ? { id: last.id, joinedAt: last.joinedAt } : null,
        });

        expect(memberIds(first)).toEqual([BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID]);
        expect(first[0]?.member?.user?.id).toBe(BRUNO_USER_ID);
        expect(first.every(({ teamId }) => teamId === ALL_HANDS_TEAM_ID)).toBe(true);
        expect(memberIds(second)).toEqual([FABIA_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "drops peeking, removed and deactivated members on the server",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* joinNewestFirst;
        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID } },
          data: { joinedAt: null },
        });

        expect(memberIds(yield* page(bruno, { limit: 10, start: null }))).toEqual([
          BRUNO_MEMBER_ID,
          AUSTIN_MEMBER_ID,
        ]);

        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID } },
          data: { disabled: true },
        });

        expect(memberIds(yield* page(bruno, { limit: 10, start: null }))).toEqual([
          BRUNO_MEMBER_ID,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "filters roles, search and the caller's own row server-side",
    () =>
      Effect.gen(function* () {
        yield* joinNewestFirst;

        const ids = (args: Omit<PageArgs, "circleSlug" | "dir" | "start">) =>
          page(bruno, { ...args, start: null }).pipe(Effect.map(memberIds));

        expect(yield* ids({ role: "admins", limit: 10 })).toEqual([
          BRUNO_MEMBER_ID,
          AUSTIN_MEMBER_ID,
        ]);
        expect(yield* ids({ role: "members", limit: 10 })).toEqual([FABIA_MEMBER_ID]);
        expect(yield* ids({ excludeSelf: true, limit: 10 })).toEqual([
          AUSTIN_MEMBER_ID,
          FABIA_MEMBER_ID,
        ]);
        expect(yield* ids({ search: "fabia", limit: 10 })).toEqual([FABIA_MEMBER_ID]);
        expect(yield* ids({ search: "austin@reintersect", limit: 10 })).toEqual([AUSTIN_MEMBER_ID]);
        expect(yield* ids({ search: "Fabia Powers", limit: 10 })).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "scopes the circle to the caller's workspace and membership",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { slug: "member-page-shared" },
        });
        const createdAt = new Date();

        yield* db.team.create({
          data: {
            id: "duplicate-all-hands-sandbox",
            name: "Sandbox All Hands",
            slug: "member-page-shared",
            emoji: "👩‍💻",
            orgId: SANDBOX_ORG_ID,
            createdAt,
            head: { create: { createdAt } },
            teamMembers: { create: { memberId: sandboxMember.id, role: "owner" } },
          },
        });
        yield* db.team.create({
          data: {
            id: "bruno-only-circle",
            name: "Bruno only",
            slug: "member-page-private",
            emoji: "🔒",
            orgId: REINTERSECT_ORG_ID,
            visibility: "private",
            createdAt,
            head: { create: { createdAt } },
            teamMembers: { create: { memberId: BRUNO_MEMBER_ID, role: "owner" } },
          },
        });

        const sandbox = {
          memberId: sandboxMember.id,
          orgId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
        };
        const sandboxRows = yield* page(sandbox, {
          circleSlug: "member-page-shared",
          limit: 10,
          start: null,
        });
        const outsiderRows = yield* runZQL(
          circleQueries.memberPage.fn({
            args: { circleSlug: "member-page-private", limit: 10, dir: "backward", start: null },
            ctx: fabia,
          }),
        );

        expect(memberIds(sandboxRows)).toEqual([sandboxMember.id]);
        expect(outsiderRows).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "resolves a single row by member id inside the same filters",
    () =>
      Effect.gen(function* () {
        const row = (
          args: Omit<Parameters<typeof circleQueries.memberRow.fn>[0]["args"], "circleSlug">,
        ) =>
          runZQL(
            circleQueries.memberRow.fn({ args: { circleSlug: "all-hands", ...args }, ctx: bruno }),
          );

        expect((yield* row({ memberId: FABIA_MEMBER_ID }))?.member?.user?.id).toBe(FABIA_USER_ID);
        expect(yield* row({ memberId: FABIA_MEMBER_ID, role: "admins" })).toBeUndefined();
        expect(yield* row({ memberId: BRUNO_MEMBER_ID, excludeSelf: true })).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "pages members who joined in the same instant without gaps, repeats or a reordered way back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: { in: JOINED_ORDER } },
          data: { joinedAt: new Date(Date.UTC(2400, 0, 1)) },
        });

        const startOf = (row: JoinedRow | undefined) =>
          row?.joinedAt == null ? null : { id: row.id, joinedAt: row.joinedAt };

        const everyone = yield* page(fabia, { limit: 10, start: null });
        const first = yield* page(fabia, { limit: 2, start: null });
        const second = yield* page(fabia, { limit: 2, start: startOf(first[1]) });
        const back = yield* runZQL(
          circleQueries.memberPage.fn({
            args: { circleSlug: "all-hands", dir: "forward", limit: 2, start: startOf(second[0]) },
            ctx: fabia,
          }),
        );

        expect(Array.sort(memberIds(everyone), Order.string)).toEqual(
          Array.sort(JOINED_ORDER, Order.string),
        );
        expect([...memberIds(first), ...memberIds(second)]).toEqual(memberIds(everyone));
        expect(memberIds(back)).toEqual(Array.reverse(memberIds(first)));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
