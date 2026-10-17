import type { AddTeamBookmarkArgsSchema } from "@reintersect/zero/mutations";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { customReactionKey } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { teamBookmarkServerMutators } from "#mutations/server/teamBookmark";

const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

type AddArgs = typeof AddTeamBookmarkArgsSchema.Type;

const addArgs = (overrides: Partial<AddArgs> = {}) => ({
  id: createId(),
  teamId: ALL_HANDS_TEAM_ID,
  parentId: null,
  kind: "link" as const,
  name: "Docs",
  href: "https://example.com",
  emoji: null,
  position: "a0",
  ...overrides,
});

const addBookmark = Effect.fn("test.addBookmark")(function* (overrides: Partial<AddArgs> = {}) {
  const args = addArgs(overrides);

  yield* runMutator(teamBookmarkServerMutators.add, { args, ctx });

  return args.id;
});

const capturedEvents = (event: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const captures = yield* posthog.getCapturedEvents;

    return captures.filter((capture) => capture.event === event);
  });

describe("committed circle bookmark analytics", () => {
  it.effect(
    "captures standard and custom emoji kinds once per added bookmark",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const customEmoji = yield* db.customEmoji.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            name: "partyparrot",
            activeName: "partyparrot",
            image: `customEmoji/${createId()}/source.png`,
          },
        });
        const standardId = createId();

        yield* addBookmark({ id: standardId, emoji: "👺" });
        yield* addBookmark({ id: standardId, emoji: "👺" });
        yield* addBookmark({ emoji: customReactionKey(customEmoji.id) });
        yield* runMutator(teamBookmarkServerMutators.update, {
          args: { id: standardId, name: "Renamed", href: "https://example.com", emoji: null },
          ctx,
        });

        const added = yield* capturedEvents("circle_bookmark_added");
        const updated = yield* capturedEvents("circle_bookmark_updated");

        expect(added.map(({ properties }) => properties?.emoji_kind)).toEqual([
          "standard",
          "custom",
        ]);
        expect(added[0]?.properties).toMatchObject({
          target_circle_id: ALL_HANDS_TEAM_ID,
          bookmark_id: standardId,
          kind: "link",
          in_folder: false,
        });
        expect(updated.map(({ properties }) => properties?.emoji_kind)).toEqual(["none"]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an unknown custom emoji before writing the bookmark",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const args = addArgs({ emoji: customReactionKey(createId()) });
        const result = yield* runMutator(teamBookmarkServerMutators.add, { args, ctx }).pipe(
          Effect.exit,
        );

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "Unknown custom emoji",
              argumentName: "emoji",
            }),
          ),
        );
        expect(yield* db.teamBookmark.count({ where: { id: args.id } })).toBe(0);
        expect(yield* capturedEvents("circle_bookmark_added")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "retains the move method and whether the bookmark landed in a folder",
    Effect.fn(
      function* () {
        const first = yield* addBookmark({ name: "First" });
        const second = yield* addBookmark({ name: "Second" });
        const folderId = yield* addBookmark({ kind: "folder", name: "Folder", href: null });

        yield* runMutator(teamBookmarkServerMutators.move, {
          args: {
            id: second,
            parentId: null,
            position: "a0",
            beforeId: null,
            afterId: first,
            method: "drag",
          },
          ctx,
        });
        yield* runMutator(teamBookmarkServerMutators.move, {
          args: {
            id: second,
            parentId: folderId,
            position: "a0",
            beforeId: null,
            afterId: null,
            method: "menu",
          },
          ctx,
        });

        const moved = yield* capturedEvents("circle_bookmark_moved");

        expect(moved.map(({ properties }) => [properties?.method, properties?.nested])).toEqual([
          ["drag", false],
          ["menu", true],
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "reports how many bookmarks a folder removal took with it",
    Effect.fn(
      function* () {
        const folderId = yield* addBookmark({ kind: "folder", name: "Folder", href: null });

        yield* addBookmark({ parentId: folderId, name: "One" });
        yield* addBookmark({ parentId: folderId, name: "Two" });
        yield* runMutator(teamBookmarkServerMutators.remove, { args: { id: folderId }, ctx });
        yield* runMutator(teamBookmarkServerMutators.remove, { args: { id: folderId }, ctx });

        const removed = yield* capturedEvents("circle_bookmark_removed");

        expect(removed.map(({ properties }) => properties)).toEqual([
          expect.objectContaining({
            target_circle_id: ALL_HANDS_TEAM_ID,
            bookmark_id: folderId,
            kind: "folder",
            removed_count: 3,
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
