import type { FindFirstQuery } from "./testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { ExternalReferenceNotFound } from "#schema/externalReferences/index";
import { REFERENCE_ORG_ID, REFERENCE_SESSION, resolveReference } from "./testFixtures";

const PERSON_TARGET = {
  provider: "reintersect",
  kind: "person",
  identifier: "member_1",
  url: "https://app.reintersect.com/people/member_1",
} as const;

const MIRA = {
  deactivated: false,
  subtitle: "Design lead",
  user: { name: "Mira Chen", firstName: null, lastName: null },
};

const personPrisma = (member: unknown) => {
  const findFirst = vi.fn((_query: FindFirstQuery) => Effect.succeed(member));

  return { findFirst, prisma: { member: { findFirst } } };
};

describe("ReintersectReferences.resolve for a person", () => {
  it.effect("reads an active member of the workspace by name", () =>
    Effect.gen(function* () {
      const { findFirst, prisma } = personPrisma(MIRA);

      const exit = yield* resolveReference({
        target: PERSON_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.succeed({
          ...PERSON_TARGET,
          access: "full",
          title: "Mira Chen",
          description: null,
          memberId: "member_1",
          subtitle: "Design lead",
        }),
      );
      expect(findFirst.mock.calls[0]?.[0].where).toStrictEqual({
        id: "member_1",
        organizationId: REFERENCE_ORG_ID,
      });
    }),
  );

  it.effect("answers an inactive member with the neutral label only", () =>
    Effect.gen(function* () {
      const { prisma } = personPrisma({ ...MIRA, deactivated: true });

      const exit = yield* resolveReference({
        target: PERSON_TARGET,
        prisma,
        session: REFERENCE_SESSION,
      });

      expect(exit).toStrictEqual(
        Exit.succeed({
          ...PERSON_TARGET,
          access: "restricted",
          title: "Person",
          description: null,
        }),
      );
      expect(JSON.stringify(exit)).not.toContain("Mira");
    }),
  );

  it.effect("names a member without a name by the kind and drops a blank subtitle", () =>
    Effect.gen(function* () {
      const { prisma } = personPrisma({
        ...MIRA,
        subtitle: " ",
        user: { name: " ", firstName: null, lastName: null },
      });

      const exit = yield* resolveReference({ target: PERSON_TARGET, prisma });

      expect(Exit.isSuccess(exit) && exit.value).toMatchObject({
        title: "Person",
        subtitle: null,
      });
    }),
  );

  it.effect("answers someone outside the workspace as gone", () =>
    Effect.gen(function* () {
      const { prisma } = personPrisma(null);

      const exit = yield* resolveReference({ target: PERSON_TARGET, prisma });

      expect(exit).toStrictEqual(
        Exit.fail(new ExternalReferenceNotFound({ message: "This person is gone" })),
      );
    }),
  );
});
