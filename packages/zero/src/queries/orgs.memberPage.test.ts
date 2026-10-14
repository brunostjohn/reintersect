import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Order } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { orgQueries } from "#queries/orgs";

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const austin = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const JOINED_ORDER = [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID, FABIA_MEMBER_ID, BRUNO_RE_MEMBER_ID];

const joinNewestFirst = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    JOINED_ORDER,
    (id, index) =>
      db.member.update({
        where: { id },
        data: { createdAt: new Date(Date.UTC(2400 - index, 0, 1)) },
      }),
    { discard: true },
  );
});

interface CreatedAtRow {
  readonly id: string;
  readonly createdAt: number;
}

const memberIds = (rows: ReadonlyArray<{ readonly id: string }>) => rows.map(({ id }) => id);

describe("orgs.memberPage", () => {
  it.effect(
    "pages the caller's workspace newest joined first and resumes from the last row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* joinNewestFirst;

        const sandboxBruno = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        yield* db.member.update({
          where: { id: sandboxBruno.id },
          data: { createdAt: new Date("2500-01-01T00:00:00Z") },
        });

        const first = yield* runZQL(
          orgQueries.memberPage.fn({
            args: { limit: 2, dir: "backward", start: null },
            ctx: fabia,
          }),
        );

        expect(memberIds(first)).toEqual([BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID]);
        expect(first.every(({ organizationId }) => organizationId === REINTERSECT_ORG_ID)).toBe(
          true,
        );
        expect(first[0]?.user?.id).toBe(BRUNO_USER_ID);

        const [, last] = first;
        const second = yield* runZQL(
          orgQueries.memberPage.fn({
            args: {
              limit: 2,
              dir: "backward",
              start: last ? { id: last.id, createdAt: last.createdAt } : null,
            },
            ctx: fabia,
          }),
        );

        expect(memberIds(second)).toEqual([FABIA_MEMBER_ID, BRUNO_RE_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "filters by role and leaves the caller out only when asked",
    () =>
      Effect.gen(function* () {
        yield* joinNewestFirst;

        const page = (args: Omit<Parameters<typeof orgQueries.memberPage.fn>[0]["args"], "dir">) =>
          runZQL(
            orgQueries.memberPage.fn({ args: { ...args, dir: "backward" }, ctx: austin }),
          ).pipe(Effect.map(memberIds));

        const admins = yield* page({ role: "admins", limit: 3, start: null });
        const members = yield* page({ role: "members", limit: 1, start: null });
        const others = yield* page({ excludeSelf: true, limit: 3, start: null });

        expect(admins).toEqual([BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID, BRUNO_RE_MEMBER_ID]);
        expect(members).toEqual([FABIA_MEMBER_ID]);
        expect(others).toEqual([BRUNO_MEMBER_ID, FABIA_MEMBER_ID, BRUNO_RE_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "searches every term against the same person and hides deactivated members",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* joinNewestFirst;

        const search = (term: string) =>
          runZQL(
            orgQueries.memberPage.fn({
              args: { search: term, limit: 10, dir: "backward", start: null },
              ctx: fabia,
            }),
          ).pipe(Effect.map(memberIds));

        expect(yield* search("  aUsTiN   PoWeRs ")).toEqual([AUSTIN_MEMBER_ID]);
        expect(yield* search("fabia@reintersect")).toEqual([FABIA_MEMBER_ID]);
        expect(yield* search("Austin Becaus")).toEqual([]);
        expect(yield* search("%")).toEqual([]);

        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* search("austin")).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "resolves a single row only inside the same workspace and filters",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sandboxBruno = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });
        const row = (args: Parameters<typeof orgQueries.memberRow.fn>[0]["args"]) =>
          runZQL(orgQueries.memberRow.fn({ args, ctx: fabia }));

        expect((yield* row({ id: AUSTIN_MEMBER_ID }))?.user?.id).toBe(AUSTIN_USER_ID);
        expect(yield* row({ id: sandboxBruno.id })).toBeUndefined();
        expect(yield* row({ id: FABIA_MEMBER_ID, excludeSelf: true })).toBeUndefined();
        expect(yield* row({ id: AUSTIN_MEMBER_ID, role: "members" })).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "pages members who joined in the same instant without gaps, repeats or a reordered way back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.member.updateMany({
          where: { id: { in: JOINED_ORDER } },
          data: { createdAt: new Date(Date.UTC(2400, 0, 1)) },
        });

        const page = (
          args: Omit<Parameters<typeof orgQueries.memberPage.fn>[0]["args"], "limit">,
        ) => runZQL(orgQueries.memberPage.fn({ args: { ...args, limit: 2 }, ctx: fabia }));
        const startOf = (row: CreatedAtRow | undefined) =>
          row === undefined ? null : { id: row.id, createdAt: row.createdAt };

        const everyone = yield* runZQL(
          orgQueries.memberPage.fn({
            args: { limit: JOINED_ORDER.length, dir: "backward", start: null },
            ctx: fabia,
          }),
        );
        const first = yield* page({ dir: "backward", start: null });
        const second = yield* page({ dir: "backward", start: startOf(first[1]) });
        const back = yield* page({ dir: "forward", start: startOf(second[0]) });

        expect(Array.sort(memberIds(everyone), Order.string)).toEqual(
          Array.sort(JOINED_ORDER, Order.string),
        );
        expect([...memberIds(first), ...memberIds(second)]).toEqual(memberIds(everyone));
        expect(memberIds(back)).toEqual(Array.reverse(memberIds(first)));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("orgs.invitationPage", () => {
  const HOUR_MS = 60 * 60 * 1000;

  const seedInvites = Effect.gen(function* () {
    const db = yield* PrismaService;

    const otherWorkspace = yield* db.organization.create({ data: { name: "Invite outsider" } });
    const invite = (id: string, data: { email: string; status?: string; expiresInMs?: number }) =>
      db.invitation.create({
        data: {
          id,
          organizationId: REINTERSECT_ORG_ID,
          email: data.email,
          role: "member",
          status: data.status ?? "pending",
          expiresAt: new Date(Date.now() + (data.expiresInMs ?? 48 * HOUR_MS)),
          createdAt: new Date(Date.now() - Number(id.slice(-1)) * HOUR_MS),
          inviterId: BRUNO_USER_ID,
        },
      });

    yield* invite("invite-1", { email: "ana@example.com" });
    yield* invite("invite-2", { email: "theo@example.com" });
    yield* invite("invite-3", { email: "expired@example.com", expiresInMs: -HOUR_MS });
    yield* invite("invite-4", { email: "accepted@example.com", status: "accepted" });
    yield* db.invitation.create({
      data: {
        id: "invite-other",
        organizationId: otherWorkspace.id,
        email: "outsider@example.com",
        role: "member",
        status: "pending",
        expiresAt: new Date(Date.now() + 48 * HOUR_MS),
        inviterId: BRUNO_USER_ID,
      },
    });
  });

  it.effect(
    "lists the workspace's live pending invites newest first for admins only",
    () =>
      Effect.gen(function* () {
        yield* seedInvites;

        const adminView = yield* runZQL(
          orgQueries.invitationPage.fn({
            args: { limit: 10, dir: "backward", start: null },
            ctx: austin,
          }),
        );
        const memberView = yield* runZQL(
          orgQueries.invitationPage.fn({
            args: { limit: 10, dir: "backward", start: null },
            ctx: fabia,
          }),
        );

        expect(memberIds(adminView).filter((id) => id.startsWith("invite-"))).toEqual([
          "invite-1",
          "invite-2",
        ]);
        expect(adminView.find(({ id }) => id === "invite-1")?.user?.id).toBe(BRUNO_USER_ID);
        expect(memberView).toEqual([]);

        const firstPage = yield* runZQL(
          orgQueries.invitationPage.fn({
            args: { search: "@example.com", limit: 1, dir: "backward", start: null },
            ctx: austin,
          }),
        );
        const [head] = firstPage;
        const nextPage = yield* runZQL(
          orgQueries.invitationPage.fn({
            args: {
              search: "@example.com",
              limit: 1,
              dir: "backward",
              start: head ? { id: head.id, createdAt: head.createdAt } : null,
            },
            ctx: austin,
          }),
        );

        expect(memberIds(firstPage)).toEqual(["invite-1"]);
        expect(memberIds(nextPage)).toEqual(["invite-2"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "searches by email and resolves single rows inside the same scope",
    () =>
      Effect.gen(function* () {
        yield* seedInvites;

        const search = yield* runZQL(
          orgQueries.invitationPage.fn({
            args: { search: "THEO", limit: 10, dir: "backward", start: null },
            ctx: austin,
          }),
        );
        const row = (id: string) =>
          runZQL(orgQueries.invitationRow.fn({ args: { id }, ctx: austin }));

        expect(memberIds(search)).toEqual(["invite-2"]);
        expect((yield* row("invite-1"))?.email).toBe("ana@example.com");
        expect(yield* row("invite-3")).toBeUndefined();
        expect(yield* row("invite-other")).toBeUndefined();
        expect(
          yield* runZQL(orgQueries.invitationRow.fn({ args: { id: "invite-1" }, ctx: fabia })),
        ).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "pages invites sent in the same instant without gaps, repeats or a reordered way back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const sentAt = new Date(Date.now() - HOUR_MS);
        const ids = ["tie-a", "tie-b", "tie-c"];

        yield* db.invitation.createMany({
          data: Array.map(ids, (id) => ({
            id,
            organizationId: REINTERSECT_ORG_ID,
            email: `${id}@tie.example.com`,
            role: "member",
            status: "pending",
            expiresAt: new Date(Date.now() + 48 * HOUR_MS),
            createdAt: sentAt,
            inviterId: BRUNO_USER_ID,
          })),
        });

        const search = "@tie.example.com";
        const page = (
          args: Omit<
            Parameters<typeof orgQueries.invitationPage.fn>[0]["args"],
            "limit" | "search"
          >,
        ) =>
          runZQL(
            orgQueries.invitationPage.fn({ args: { ...args, search, limit: 1 }, ctx: austin }),
          );
        const startOf = (row: CreatedAtRow | undefined) =>
          row === undefined ? null : { id: row.id, createdAt: row.createdAt };

        const everyone = yield* runZQL(
          orgQueries.invitationPage.fn({
            args: { search, limit: 10, dir: "backward", start: null },
            ctx: austin,
          }),
        );
        const first = yield* page({ dir: "backward", start: null });
        const second = yield* page({ dir: "backward", start: startOf(first[0]) });
        const third = yield* page({ dir: "backward", start: startOf(second[0]) });
        const back = yield* page({ dir: "forward", start: startOf(third[0]) });

        expect(Array.sort(memberIds(everyone), Order.string)).toEqual(ids);
        expect([...memberIds(first), ...memberIds(second), ...memberIds(third)]).toEqual(
          memberIds(everyone),
        );
        expect(memberIds(back)).toEqual(memberIds(second));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
