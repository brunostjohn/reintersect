import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Array, Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { personQueries } from "#queries/people";

const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

type EveryonePageArgs = Parameters<typeof personQueries.everyonePage.fn>[0]["args"];

const page = (args: EveryonePageArgs) => runZQL(personQueries.everyonePage.fn({ args, ctx }));

const everyone = (search?: string) => page({ search, limit: 100, dir: "forward", start: null });

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

const sortNames = (rows: ReadonlyArray<{ readonly sortName: string }>) =>
  Array.map(rows, ({ sortName }) => sortName);

const cursorOf = (row: { readonly id: string; readonly sortName: string } | undefined) =>
  row === undefined ? null : { id: row.id, sortName: row.sortName };

describe("people.everyonePage", () => {
  it.effect(
    "lists everyone else in the workspace A to Z and pages both ways from a cursor",
    () =>
      Effect.gen(function* () {
        const all = yield* everyone();

        expect(Array.take(sortNames(all), 3)).toEqual([
          "austin powers",
          "bruno st john",
          "fabia becaus",
        ]);
        expect(all.length).toBeGreaterThan(8);
        expect(ids(all)).not.toContain(BRUNO_MEMBER_ID);
        expect(
          Array.every(all, ({ organizationId }) => organizationId === REINTERSECT_ORG_ID),
        ).toBe(true);
        expect(all[0]?.user?.firstName).toBe("Austin");

        const first = yield* page({ limit: 4, dir: "forward", start: null });
        const second = yield* page({ limit: 4, dir: "forward", start: cursorOf(first[3]) });
        const before = yield* page({ limit: 3, dir: "backward", start: cursorOf(all[5]) });

        expect(ids(Array.appendAll(first, second))).toEqual(ids(Array.take(all, 8)));
        expect(ids(before)).toEqual(ids(Array.reverse(all.slice(2, 5))));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "searches names and titles, matching every term against the same person",
    () =>
      Effect.gen(function* () {
        const search = (term: string) => everyone(term).pipe(Effect.map(ids));

        expect(yield* search("  FaBiA ")).toEqual([FABIA_MEMBER_ID]);
        expect(yield* search("engineer")).toEqual([AUSTIN_MEMBER_ID]);
        expect(yield* search("st john")).toEqual([BRUNO_RE_MEMBER_ID]);
        expect(yield* search("ceo becaus")).toEqual([FABIA_MEMBER_ID]);
        expect(yield* search("austin becaus")).toEqual([]);
        expect(yield* search("%")).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "follows a rename into its new place and drops deactivated people",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.user.update({
          where: { id: FABIA_USER_ID },
          data: { name: "Aaliyah Zed", firstName: "Aaliyah", lastName: "Zed" },
        });
        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        const all = yield* everyone();

        expect(Array.take(ids(all), 2)).toEqual([FABIA_MEMBER_ID, BRUNO_RE_MEMBER_ID]);
        expect(all[0]?.sortName).toBe("aaliyah zed");
        expect(ids(all)).not.toContain(AUSTIN_MEMBER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a deactivated caller nobody",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* everyone()).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("people.everyoneRow", () => {
  it.effect(
    "resolves one person only inside the caller's workspace and search",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sandboxFabia = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: FABIA_USER_ID },
        });
        const row = (args: Parameters<typeof personQueries.everyoneRow.fn>[0]["args"]) =>
          runZQL(personQueries.everyoneRow.fn({ args, ctx }));

        expect((yield* row({ id: FABIA_MEMBER_ID }))?.user?.id).toBe(FABIA_USER_ID);
        expect(yield* row({ id: sandboxFabia.id })).toBeUndefined();
        expect(yield* row({ id: BRUNO_MEMBER_ID })).toBeUndefined();
        expect(yield* row({ id: FABIA_MEMBER_ID, search: "austin" })).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
