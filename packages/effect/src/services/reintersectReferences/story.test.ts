import type { FindFirstQuery } from "./testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { storyAccessibleWhere } from "@reintersect/database";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { ExternalReferenceNotFound } from "#schema/externalReferences/index";
import { REFERENCE_ORG_ID, REFERENCE_SESSION, resolveReference } from "./testFixtures";

const STORY_TARGET = {
  provider: "reintersect",
  kind: "story",
  identifier: "story_1",
  url: "https://app.reintersect.com/stories/story_1",
} as const;

const ACTIVE = new Date("2026-10-20T09:00:00.000Z");

const MOVED_ACTIVE = new Date("2026-10-23T15:00:00.000Z");

const STORY = {
  emoji: "🚀",
  title: "Pricing launch",
  phase: "doing",
  whereStands: "  Pricing ships Friday.  ",
  lastActivityAt: ACTIVE,
  dismissedAt: null,
  archivedAt: null,
  mergedIntoStoryId: null,
};

const MERGED = { ...STORY, mergedIntoStoryId: "story_2" };

const MOVED_TO = {
  ...STORY,
  emoji: "🛫",
  title: "Self-serve launch",
  phase: "waiting",
  whereStands: "Pricing now lives here.",
  lastActivityAt: MOVED_ACTIVE,
};

interface StoryFixtureOptions {
  readonly stories?: Readonly<Record<string, unknown>>;
  readonly readable?: ReadonlyArray<string>;
}

const storyPrisma = ({
  stories = { story_1: STORY },
  readable = ["story_1", "story_2"],
}: StoryFixtureOptions) => {
  const findFirst = vi.fn((query: FindFirstQuery) =>
    Effect.succeed(stories[String(query.where.id)] ?? null),
  );
  const findMany = vi.fn((_query: FindFirstQuery) =>
    Effect.succeed(readable.map((id) => ({ id }))),
  );

  return { findFirst, findMany, prisma: { story: { findFirst, findMany } } };
};

describe("ReintersectReferences.resolve for a story", () => {
  it.effect("reads a story the viewer can open", () =>
    Effect.gen(function* () {
      const { prisma } = storyPrisma({});

      const exit = yield* resolveReference({
        target: STORY_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.succeed({
          ...STORY_TARGET,
          access: "full",
          title: "Pricing launch",
          description: null,
          emoji: "🚀",
          phase: "doing",
          whereStands: "Pricing ships Friday.",
          lastActivityAt: ACTIVE.toISOString(),
          dismissed: false,
          archived: false,
        }),
      );
    }),
  );

  it.effect("looks the story up in the workspace, merged or not", () =>
    Effect.gen(function* () {
      const { findFirst, prisma } = storyPrisma({});

      yield* resolveReference({ target: STORY_TARGET, prisma });

      expect(findFirst.mock.calls[0]?.[0].where).toStrictEqual({
        id: "story_1",
        organizationId: REFERENCE_ORG_ID,
      });
    }),
  );

  it.effect("checks the viewer with the shared story audience rule", () =>
    Effect.gen(function* () {
      const { findMany, prisma } = storyPrisma({});

      yield* resolveReference({ target: STORY_TARGET, prisma, session: REFERENCE_SESSION });

      expect(findMany.mock.calls[0]?.[0].where).toStrictEqual({
        AND: [{ id: { in: ["story_1"] } }, storyAccessibleWhere(REFERENCE_SESSION)],
      });
    }),
  );

  it.effect("answers a story the viewer can't open with the neutral label only", () =>
    Effect.gen(function* () {
      const { prisma } = storyPrisma({ readable: [] });

      const exit = yield* resolveReference({
        target: STORY_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.succeed({ ...STORY_TARGET, access: "restricted", title: "Story", description: null }),
      );
      expect(JSON.stringify(exit)).not.toContain("Pricing");
    }),
  );

  it.effect("skips the access check without a viewer", () =>
    Effect.gen(function* () {
      const { findMany, prisma } = storyPrisma({ readable: [] });

      const exit = yield* resolveReference({ target: STORY_TARGET, prisma });

      expect(Exit.isSuccess(exit) && exit.value.access).toBe("full");
      expect(findMany).not.toHaveBeenCalled();
    }),
  );

  it.effect("names an untitled story by its kind and drops blank fields", () =>
    Effect.gen(function* () {
      const { prisma } = storyPrisma({
        stories: { story_1: { ...STORY, emoji: null, title: "  ", whereStands: " " } },
      });

      const exit = yield* resolveReference({ target: STORY_TARGET, prisma });

      expect(Exit.isSuccess(exit) && exit.value).toMatchObject({
        title: "Story",
        emoji: null,
        whereStands: null,
      });
    }),
  );

  it.effect("flags a dismissed or archived story and still reads it", () =>
    Effect.gen(function* () {
      const dismissed = yield* resolveReference({
        target: STORY_TARGET,
        prisma: storyPrisma({ stories: { story_1: { ...STORY, dismissedAt: ACTIVE } } }).prisma,
      });
      const archived = yield* resolveReference({
        target: STORY_TARGET,
        prisma: storyPrisma({ stories: { story_1: { ...STORY, archivedAt: ACTIVE } } }).prisma,
      });

      expect(Exit.isSuccess(dismissed) && dismissed.value).toMatchObject({
        access: "full",
        title: "Pricing launch",
        dismissed: true,
        archived: false,
      });
      expect(Exit.isSuccess(archived) && archived.value).toMatchObject({
        access: "full",
        title: "Pricing launch",
        dismissed: false,
        archived: true,
      });
    }),
  );

  it.effect("answers a story that doesn't exist as gone", () =>
    Effect.gen(function* () {
      const { prisma } = storyPrisma({ stories: {} });

      const exit = yield* resolveReference({
        target: STORY_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This story is gone" })),
      );
    }),
  );
});

describe("ReintersectReferences.resolve for a merged story", () => {
  it.effect("follows the merge and reads the story it moved into, keeping the written link", () =>
    Effect.gen(function* () {
      const { findFirst, findMany, prisma } = storyPrisma({
        stories: { story_1: MERGED, story_2: MOVED_TO },
      });

      const exit = yield* resolveReference({
        target: STORY_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.succeed({
          ...STORY_TARGET,
          access: "full",
          title: "Self-serve launch",
          description: null,
          emoji: "🛫",
          phase: "waiting",
          whereStands: "Pricing now lives here.",
          lastActivityAt: MOVED_ACTIVE.toISOString(),
          dismissed: false,
          archived: false,
        }),
      );
      expect(findFirst.mock.calls[1]?.[0].where).toStrictEqual({
        id: "story_2",
        organizationId: REFERENCE_ORG_ID,
      });
      expect(findMany.mock.calls[0]?.[0].where).toStrictEqual({
        AND: [{ id: { in: ["story_1", "story_2"] } }, storyAccessibleWhere(REFERENCE_SESSION)],
      });
    }),
  );

  it.effect.each([
    { case: "the story it moved into", readable: ["story_1"] },
    { case: "the story as written", readable: ["story_2"] },
  ])("answers the neutral label when the viewer can't open $case", ({ readable }) =>
    Effect.gen(function* () {
      const { prisma } = storyPrisma({ stories: { story_1: MERGED, story_2: MOVED_TO }, readable });

      const exit = yield* resolveReference({
        target: STORY_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.succeed({ ...STORY_TARGET, access: "restricted", title: "Story", description: null }),
      );
      expect(JSON.stringify(exit)).not.toMatch(/Pricing|Self-serve/u);
    }),
  );

  it.effect("follows the merge without a viewer", () =>
    Effect.gen(function* () {
      const { findMany, prisma } = storyPrisma({ stories: { story_1: MERGED, story_2: MOVED_TO } });

      const exit = yield* resolveReference({ target: STORY_TARGET, prisma });

      expect(Exit.isSuccess(exit) && exit.value).toMatchObject({
        access: "full",
        title: "Self-serve launch",
      });
      expect(findMany).not.toHaveBeenCalled();
    }),
  );

  it.effect("answers gone only when the story it moved into doesn't exist", () =>
    Effect.gen(function* () {
      const { prisma } = storyPrisma({ stories: { story_1: MERGED } });

      const exit = yield* resolveReference({
        target: STORY_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This story is gone" })),
      );
    }),
  );
});
