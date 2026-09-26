import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
import { Effect, Exit, Option } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runTransaction,
} from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { teamBookmarkClientMutators } from "#mutations/teamBookmark";

type AddArgs = Parameters<typeof teamBookmarkClientMutators.add.fn>[0]["args"];
type MoveArgs = Parameters<typeof teamBookmarkClientMutators.move.fn>[0]["args"];

const NOT_ALLOWED = Exit.fail(
  new NotAllowedException({ message: "You can't manage bookmarks in this circle." }),
);

const invalid = (message: string, argumentName: string) =>
  Exit.fail(new InvalidArgumentException({ message, argumentName }));

const add = (overrides: Partial<AddArgs> = {}, ctx = BRUNO_CTX) =>
  runMutator(teamBookmarkClientMutators.add, {
    args: {
      id: createId(),
      teamId: ALL_HANDS_TEAM_ID,
      parentId: null,
      kind: "link",
      name: "Docs",
      href: "https://example.com",
      emoji: null,
      position: "a0",
      ...overrides,
    },
    ctx,
  }).pipe(Effect.exit);

const addRow = Effect.fn("test.addRow")(function* (overrides: Partial<AddArgs> = {}) {
  const id = createId();

  const result = yield* add({ ...overrides, id });

  expect(result).toStrictEqual(Exit.succeed(undefined));

  return id;
});

const addFolder = (name = "Folder") => addRow({ kind: "folder", name, href: null });

const move = (args: Partial<MoveArgs> & Pick<MoveArgs, "id">, ctx = BRUNO_CTX) =>
  runMutator(teamBookmarkClientMutators.move, {
    args: {
      parentId: null,
      position: "a0",
      beforeId: null,
      afterId: null,
      method: "drag",
      ...args,
    },
    ctx,
  }).pipe(Effect.exit);

const rowsIn = Effect.fn("test.rowsIn")(function* (teamId: string) {
  const db = yield* PrismaService;

  return yield* db.teamBookmark.findMany({
    where: { teamId },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
});

const findRow = Effect.fn("test.findRow")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.teamBookmark.findUniqueOrThrow({ where: { id } });
});

const seedForeignRow = Effect.fn("test.seedForeignRow")(function* (kind: "link" | "folder") {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.teamBookmark.create({
    data: {
      id,
      teamId: FRENS_TEAM_ID,
      kind,
      name: "Elsewhere",
      href: kind === "link" ? "https://example.org" : null,
      position: "a0",
    },
  });

  return id;
});

describe("[zero.client] teamBookmark.add", () => {
  it.effect(
    "lets circle owners and admins add links, folders and links inside folders",
    () =>
      Effect.gen(function* () {
        const linkId = createId();
        const folderId = createId();
        const childId = createId();

        expect(yield* add({ id: linkId, emoji: "👺" })).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* add({ id: folderId, kind: "folder", name: "Specs", href: null }, AUSTIN_CTX),
        ).toStrictEqual(Exit.succeed(undefined));
        expect(yield* add({ id: childId, parentId: folderId })).toStrictEqual(
          Exit.succeed(undefined),
        );

        const link = yield* findRow(linkId);
        const folder = yield* findRow(folderId);
        const child = yield* findRow(childId);

        expect(link).toMatchObject({
          kind: "link",
          emoji: "👺",
          parentId: null,
          addedByMemberId: BRUNO_MEMBER_ID,
        });
        expect(folder).toMatchObject({ kind: "folder", href: null, parentId: null });
        expect(child.parentId).toBe(folderId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects circle members and people outside the circle",
    () =>
      Effect.gen(function* () {
        const before = yield* rowsIn(ALL_HANDS_TEAM_ID);

        expect(yield* add({}, FABIA_CTX)).toStrictEqual(NOT_ALLOWED);
        expect(yield* add({ teamId: FABIA_TEAM_ID })).toStrictEqual(NOT_ALLOWED);
        expect(yield* rowsIn(ALL_HANDS_TEAM_ID)).toHaveLength(before.length);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects inconsistent shapes, parents that are not folders here and malformed emoji",
    () =>
      Effect.gen(function* () {
        const folderId = yield* addFolder();
        const linkId = yield* addRow();
        const foreignFolderId = yield* seedForeignRow("folder");
        const notAFolder = invalid("Choose a folder in this circle.", "parentId");

        expect(yield* add({ href: null })).toStrictEqual(
          invalid("Add a web address for this bookmark.", "href"),
        );
        expect(yield* add({ kind: "folder" })).toStrictEqual(
          invalid("Folders don't have a web address.", "href"),
        );
        expect(yield* add({ kind: "folder", href: null, parentId: folderId })).toStrictEqual(
          invalid("Folders can't go inside other folders.", "parentId"),
        );
        expect(yield* add({ parentId: linkId })).toStrictEqual(notAFolder);
        expect(yield* add({ parentId: foreignFolderId })).toStrictEqual(notAFolder);
        expect(yield* add({ emoji: "custom:" })).toStrictEqual(
          invalid("Choose a valid emoji.", "emoji"),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "appends after the last sibling when the candidate position sorts before it",
    () =>
      Effect.gen(function* () {
        const rootBefore = (yield* rowsIn(ALL_HANDS_TEAM_ID)).filter(
          ({ parentId }) => parentId === null,
        );
        const lastPosition = rootBefore.at(-1)?.position ?? "";

        const id = yield* addRow({ position: "a0" });
        const row = yield* findRow(id);
        const rootAfter = (yield* rowsIn(ALL_HANDS_TEAM_ID)).filter(
          ({ parentId }) => parentId === null,
        );

        expect(row.position > lastPosition).toBe(true);
        expect(rootAfter.at(-1)?.id).toBe(id);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "stops at the circle bookmark limit",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const existing = yield* rowsIn(ALL_HANDS_TEAM_ID);

        yield* db.teamBookmark.createMany({
          data: Array.from({ length: TEAM_BOOKMARK_LIMIT - existing.length }, (_, index) => ({
            teamId: ALL_HANDS_TEAM_ID,
            kind: "link" as const,
            name: `Link ${index}`,
            href: `https://example.com/${index}`,
            position: `b${index.toString().padStart(2, "0")}`,
          })),
        });

        expect(yield* add()).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You can add up to 50 bookmarks in a circle." }),
          ),
        );
        expect(yield* rowsIn(ALL_HANDS_TEAM_ID)).toHaveLength(TEAM_BOOKMARK_LIMIT);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "treats a replay of the same id as a no-op",
    () =>
      Effect.gen(function* () {
        const id = createId();

        expect(yield* add({ id, name: "First" })).toStrictEqual(Exit.succeed(undefined));
        expect(yield* add({ id, name: "Second", href: null })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect((yield* findRow(id)).name).toBe("First");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] teamBookmark.update", () => {
  it.effect(
    "updates name, address and emoji for admins and validates the row's kind",
    () =>
      Effect.gen(function* () {
        const linkId = yield* addRow();
        const folderId = yield* addFolder();
        const update = (
          args: Parameters<typeof teamBookmarkClientMutators.update.fn>[0]["args"],
          ctx = BRUNO_CTX,
        ) => runMutator(teamBookmarkClientMutators.update, { args, ctx }).pipe(Effect.exit);

        expect(
          yield* update(
            { id: linkId, name: "Renamed", href: "https://example.com/new", emoji: "📌" },
            AUSTIN_CTX,
          ),
        ).toStrictEqual(Exit.succeed(undefined));
        expect(yield* findRow(linkId)).toMatchObject({
          name: "Renamed",
          href: "https://example.com/new",
          emoji: "📌",
        });

        expect(yield* update({ id: linkId, name: "Link", href: null, emoji: null })).toStrictEqual(
          invalid("Add a web address for this bookmark.", "href"),
        );
        expect(
          yield* update({ id: folderId, name: "Folder", href: "https://example.com", emoji: null }),
        ).toStrictEqual(invalid("Folders don't have a web address.", "href"));
        expect(
          yield* update({
            id: linkId,
            name: "Link",
            href: "https://example.com",
            emoji: "custom:",
          }),
        ).toStrictEqual(invalid("Choose a valid emoji.", "emoji"));
        expect(
          yield* update(
            { id: linkId, name: "Link", href: "https://example.com", emoji: null },
            FABIA_CTX,
          ),
        ).toStrictEqual(NOT_ALLOWED);
        expect(
          yield* update({ id: createId(), name: "Gone", href: null, emoji: null }),
        ).toStrictEqual(Exit.succeed(undefined));
        expect((yield* findRow(linkId)).name).toBe("Renamed");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] teamBookmark.move", () => {
  it.effect(
    "reorders at the root, moves into and out of folders and ignores foreign neighbours",
    () =>
      Effect.gen(function* () {
        const first = yield* addRow({ name: "First" });
        const second = yield* addRow({ name: "Second" });
        const third = yield* addRow({ name: "Third" });
        const folderId = yield* addFolder();
        const foreignLinkId = yield* seedForeignRow("link");
        const rootOrder = Effect.map(rowsIn(ALL_HANDS_TEAM_ID), (rows) =>
          rows
            .filter(({ id, parentId }) => parentId === null && [first, second, third].includes(id))
            .map(({ id }) => id),
        );

        expect(
          yield* move({ id: third, position: "zz", beforeId: first, afterId: second }),
        ).toStrictEqual(Exit.succeed(undefined));
        expect(yield* rootOrder).toStrictEqual([first, third, second]);

        expect(yield* move({ id: third, parentId: folderId, method: "menu" })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect((yield* findRow(third)).parentId).toBe(folderId);

        expect(yield* move({ id: third, position: "a0", beforeId: foreignLinkId })).toStrictEqual(
          Exit.succeed(undefined),
        );
        expect(yield* findRow(third)).toMatchObject({ parentId: null, position: "a0" });

        expect(yield* move({ id: second, parentId: folderId }, FABIA_CTX)).toStrictEqual(
          NOT_ALLOWED,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps folders at the root and parents inside folders of the same circle",
    () =>
      Effect.gen(function* () {
        const folderId = yield* addFolder("One");
        const otherFolderId = yield* addFolder("Two");
        const linkId = yield* addRow();
        const foreignFolderId = yield* seedForeignRow("folder");
        const notAFolder = invalid("Choose a folder in this circle.", "parentId");

        expect(yield* move({ id: folderId, parentId: otherFolderId })).toStrictEqual(
          invalid("Folders can't go inside other folders.", "parentId"),
        );
        expect(yield* move({ id: linkId, parentId: linkId })).toStrictEqual(
          invalid("A bookmark can't go inside itself.", "parentId"),
        );
        expect(yield* move({ id: linkId, parentId: foreignFolderId })).toStrictEqual(notAFolder);
        expect((yield* findRow(folderId)).parentId).toBeNull();
        expect((yield* findRow(linkId)).parentId).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] teamBookmark.remove", () => {
  it.effect(
    "removes a link, removes a folder with its children and ignores repeats",
    () =>
      Effect.gen(function* () {
        const linkId = yield* addRow();
        const folderId = yield* addFolder();
        const childIds = [
          yield* addRow({ parentId: folderId, name: "Child one" }),
          yield* addRow({ parentId: folderId, name: "Child two" }),
        ];
        const removeExit = (id: string, ctx = BRUNO_CTX) =>
          runMutator(teamBookmarkClientMutators.remove, { args: { id }, ctx }).pipe(Effect.exit);
        const removeResult = (id: string) =>
          runTransaction(
            teamBookmarkClientMutators.remove.effect({ args: { id }, ctx: BRUNO_CTX }),
          );

        expect(yield* removeExit(linkId, FABIA_CTX)).toStrictEqual(NOT_ALLOWED);
        expect(yield* removeResult(linkId)).toStrictEqual(
          Option.some({ teamId: ALL_HANDS_TEAM_ID, kind: "link", removedIds: [linkId] }),
        );

        const removedFolder = yield* removeResult(folderId);
        const removedIds = Option.match(removedFolder, {
          onNone: () => [],
          onSome: (value) => value.removedIds,
        });

        expect(Option.map(removedFolder, ({ kind }) => kind)).toStrictEqual(Option.some("folder"));
        expect([...removedIds].sort()).toStrictEqual([...childIds, folderId].sort());

        const remaining = (yield* rowsIn(ALL_HANDS_TEAM_ID)).map(({ id }) => id);

        expect(remaining).not.toContain(linkId);
        expect(remaining).not.toContain(folderId);
        expect(remaining.some((id) => childIds.includes(id))).toBe(false);
        expect(yield* removeResult(folderId)).toStrictEqual(Option.none());
        expect(yield* removeExit(folderId)).toStrictEqual(Exit.succeed(undefined));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
