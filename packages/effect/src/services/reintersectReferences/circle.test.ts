import type { FindFirstQuery } from "./testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { teamAccessibleBy } from "@reintersect/database";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { ExternalReferenceNotFound } from "#schema/externalReferences/index";
import { REFERENCE_ORG_ID, REFERENCE_SESSION, resolveReference } from "./testFixtures";

const CIRCLE_TARGET = {
  provider: "reintersect",
  kind: "circle",
  identifier: "eng",
  url: "https://app.reintersect.com/circles/eng",
} as const;

const CIRCLE = {
  id: "circle_1",
  name: "Engineering",
  slug: "eng",
  emoji: "🛠️",
  description: "Where the platform gets built",
  visibility: "private",
  external: false,
};

interface CircleFixtureOptions {
  readonly circle?: unknown;
  readonly open?: boolean;
}

const circlePrisma = ({ circle = CIRCLE, open = true }: CircleFixtureOptions) => {
  const access = open ? { id: "circle_1" } : null;
  const findFirst = vi.fn((query: FindFirstQuery) =>
    Effect.succeed("AND" in query.where ? access : circle),
  );

  return { findFirst, prisma: { team: { findFirst } } };
};

describe("ReintersectReferences.resolve for a circle", () => {
  it.effect("reads a circle the viewer belongs to by its slug", () =>
    Effect.gen(function* () {
      const { findFirst, prisma } = circlePrisma({});

      const exit = yield* resolveReference({
        target: CIRCLE_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.succeed({
          ...CIRCLE_TARGET,
          access: "full",
          title: "Engineering",
          description: "Where the platform gets built",
          circleId: "circle_1",
          circleSlug: "eng",
          circleEmoji: "🛠️",
          visibility: "private",
          external: false,
        }),
      );
      expect(findFirst.mock.calls.map(([query]) => query.where)).toStrictEqual([
        { slug: "eng", orgId: REFERENCE_ORG_ID },
        { AND: [{ id: "circle_1" }, teamAccessibleBy(REFERENCE_SESSION)] },
      ]);
    }),
  );

  it.effect("answers a circle the viewer can't see with the neutral label only", () =>
    Effect.gen(function* () {
      const { prisma } = circlePrisma({ open: false });

      const exit = yield* resolveReference({
        target: CIRCLE_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.succeed({
          ...CIRCLE_TARGET,
          access: "restricted",
          title: "Circle",
          description: null,
        }),
      );
      expect(JSON.stringify(exit)).not.toContain("Engineering");
    }),
  );

  it.effect("skips the access check without a viewer", () =>
    Effect.gen(function* () {
      const { findFirst, prisma } = circlePrisma({ open: false });

      const exit = yield* resolveReference({ target: CIRCLE_TARGET, prisma });

      expect(Exit.isSuccess(exit) && exit.value.access).toBe("full");
      expect(findFirst).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("answers a slug no circle in the workspace has as gone", () =>
    Effect.gen(function* () {
      const { prisma } = circlePrisma({ circle: null });

      const exit = yield* resolveReference({
        target: CIRCLE_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This circle is gone" })),
      );
    }),
  );
});
