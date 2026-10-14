import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { customEmojiQueries } from "#queries/customEmoji";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const DAY_ONE = new Date("2026-01-01T00:00:00.000Z");
const DAY_TWO = new Date("2026-01-02T00:00:00.000Z");
const DAY_THREE = new Date("2026-01-03T00:00:00.000Z");

interface SeedEmojiOptions {
  readonly id: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly organizationId?: string;
  readonly teamId?: string;
  readonly deleted?: boolean;
}

const seedEmoji = ({
  id,
  name,
  createdAt,
  organizationId = REINTERSECT_ORG_ID,
  teamId,
  deleted = false,
}: SeedEmojiOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.customEmoji.create({
      data: {
        id,
        organizationId,
        teamId,
        addedByMemberId: organizationId === REINTERSECT_ORG_ID ? BRUNO_MEMBER_ID : undefined,
        name,
        activeName: deleted ? null : name,
        image: `emoji/${name}.png`,
        deletedAt: deleted ? DAY_THREE : null,
        createdAt,
      },
    });
  });

const seedAlias = (customEmojiId: string, name: string, organizationId = REINTERSECT_ORG_ID) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.customEmojiAlias.create({ data: { organizationId, customEmojiId, name } });
  });

const seedSettingsEmoji = Effect.gen(function* () {
  yield* seedEmoji({ id: "emoji-b", name: "party", createdAt: DAY_ONE });
  yield* seedEmoji({ id: "emoji-a", name: "wave", createdAt: DAY_ONE });
  yield* seedEmoji({ id: "emoji-c", name: "shipit", createdAt: DAY_TWO });
  yield* seedEmoji({ id: "emoji-d", name: "lgtm", createdAt: DAY_THREE });
  yield* seedEmoji({
    id: "emoji-circle",
    name: "fabia-wave",
    createdAt: DAY_ONE,
    teamId: FABIA_TEAM_ID,
  });
  yield* seedEmoji({ id: "emoji-removed", name: "old-party", createdAt: DAY_ONE, deleted: true });
  yield* seedEmoji({
    id: "emoji-sandbox",
    name: "sandbox",
    createdAt: DAY_ONE,
    organizationId: SANDBOX_ORG_ID,
  });
  yield* seedAlias("emoji-c", "ship");
  yield* seedAlias("emoji-circle", "hello-fabia");
});

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => rows.map(({ id }) => id);

type PageArgs = Parameters<typeof customEmojiQueries.page.fn>[0]["args"];

const page = (args: PageArgs, ctx = bruno) =>
  runZQL(customEmojiQueries.page.fn({ args, ctx })).pipe(Effect.map(ids));

describe("customEmojiQueries.page", () => {
  it.effect(
    "pages the workspace's live emoji oldest first and resumes from the last row",
    () =>
      Effect.gen(function* () {
        yield* seedSettingsEmoji;

        const first = yield* runZQL(
          customEmojiQueries.page.fn({
            args: { teamId: null, limit: 2, dir: "forward", start: null },
            ctx: bruno,
          }),
        );

        expect(ids(first)).toEqual(["emoji-a", "emoji-b"]);
        expect(first[0]?.addedByMember?.user?.id).toBe(BRUNO_USER_ID);

        const [, last] = first;
        const second = yield* page({
          teamId: null,
          limit: 2,
          dir: "forward",
          start: last ? { id: last.id, createdAt: last.createdAt } : null,
        });
        const newestFirst = yield* page({ teamId: null, limit: 10, dir: "backward", start: null });
        const beforeShipit = yield* page({
          teamId: null,
          limit: 10,
          dir: "backward",
          start: { id: "emoji-c", createdAt: DAY_TWO.getTime() },
        });

        expect(second).toEqual(["emoji-c", "emoji-d"]);
        expect(newestFirst).toEqual(["emoji-d", "emoji-c", "emoji-b", "emoji-a"]);
        expect(beforeShipit).toEqual(["emoji-b", "emoji-a"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "scopes a circle page to that circle's live emoji with their aliases",
    () =>
      Effect.gen(function* () {
        yield* seedSettingsEmoji;

        const rows = yield* runZQL(
          customEmojiQueries.page.fn({
            args: { teamId: FABIA_TEAM_ID, limit: 10, dir: "forward", start: null },
            ctx: fabia,
          }),
        );

        expect(ids(rows)).toEqual(["emoji-circle"]);
        expect(rows[0]?.aliases.map(({ name }) => name)).toEqual(["hello-fabia"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "searches names and aliases and treats wildcards literally",
    () =>
      Effect.gen(function* () {
        yield* seedSettingsEmoji;

        const search = (term: string) =>
          page({ teamId: null, search: term, limit: 10, dir: "forward", start: null });

        expect(yield* search("WAV")).toEqual(["emoji-a"]);
        expect(yield* search("ship")).toEqual(["emoji-c"]);
        expect(yield* search("old-party")).toEqual([]);
        expect(yield* search("%")).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides every emoji from a deactivated member and a foreign member id",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedSettingsEmoji;

        const args: PageArgs = { teamId: null, limit: 10, dir: "forward", start: null };
        const foreign = yield* page(args, { ...bruno, memberId: FABIA_MEMBER_ID });

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        expect(foreign).toEqual([]);
        expect(yield* page(args)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("customEmojiQueries.row", () => {
  it.effect(
    "resolves a single emoji only inside the same scope",
    () =>
      Effect.gen(function* () {
        yield* seedSettingsEmoji;

        const row = (args: Parameters<typeof customEmojiQueries.row.fn>[0]["args"]) =>
          runZQL(customEmojiQueries.row.fn({ args, ctx: bruno }));

        expect(
          (yield* row({ teamId: null, id: "emoji-c" }))?.aliases.map(({ name }) => name),
        ).toEqual(["ship"]);
        expect(yield* row({ teamId: FABIA_TEAM_ID, id: "emoji-c" })).toBeUndefined();
        expect(yield* row({ teamId: null, id: "emoji-circle" })).toBeUndefined();
        expect(yield* row({ teamId: null, id: "emoji-removed" })).toBeUndefined();
        expect(yield* row({ teamId: null, id: "emoji-sandbox" })).toBeUndefined();
        expect(yield* row({ teamId: null, id: "emoji-c", search: "party" })).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("customEmojiQueries.byName", () => {
  it.effect(
    "finds the live emoji holding a name or an alias across the workspace",
    () =>
      Effect.gen(function* () {
        yield* seedSettingsEmoji;

        const holder = (name: string, ctx = bruno) =>
          runZQL(customEmojiQueries.byName.fn({ args: { name }, ctx })).pipe(
            Effect.map((row) => row?.id),
          );

        expect(yield* holder("party")).toBe("emoji-b");
        expect(yield* holder("ship")).toBe("emoji-c");
        expect(yield* holder("hello-fabia")).toBe("emoji-circle");
        expect(yield* holder("old-party")).toBeUndefined();
        expect(yield* holder("sandbox")).toBeUndefined();
        expect(yield* holder("unused")).toBeUndefined();
        expect(yield* holder("party", { ...bruno, memberId: FABIA_MEMBER_ID })).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
