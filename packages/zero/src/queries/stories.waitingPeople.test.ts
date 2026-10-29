import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  sandboxBrunoCtx,
  seedPerson,
} from "#__test__/index";
import { storyQueries } from "#queries/stories";

const seedSandboxPerson = (name: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.person.create({
      data: {
        organizationId: SANDBOX_ORG_ID,
        kind: "external",
        name,
        normalizedName: name.toLowerCase(),
      },
      select: { id: true },
    }),
  ).pipe(Effect.map(({ id }) => id));

describe("stories.waitingPeople", () => {
  it.effect(
    "returns the waited-on people in the viewer's workspace, with member faces",
    Effect.fn(
      function* () {
        const dana = yield* seedPerson({ name: "Dana Scully" });
        const bruno = yield* seedPerson({
          name: "Bruno",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });
        const elsewhere = yield* seedSandboxPerson("Walter Skinner");
        const personIds = [dana, elsewhere, bruno, "person-gone"];

        const forBruno = yield* runZQL(
          storyQueries.waitingPeople.fn({ args: { personIds }, ctx: BRUNO_CTX }),
        );
        const forFabia = yield* runZQL(
          storyQueries.waitingPeople.fn({ args: { personIds }, ctx: FABIA_CTX }),
        );

        expect(forBruno.map(({ id, name, kind }) => ({ id, name, kind }))).toStrictEqual([
          { id: bruno, name: "Bruno", kind: "member" },
          { id: dana, name: "Dana Scully", kind: "external" },
        ]);
        expect(forBruno[0]?.member?.user?.id).toBe(BRUNO_USER_ID);
        expect(forBruno[1]?.member?.user?.id).toBeUndefined();
        expect(forFabia.map(({ id }) => id)).toStrictEqual([bruno, dana]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never returns a person from another workspace",
    Effect.fn(
      function* () {
        const dana = yield* seedPerson({ name: "Dana Scully" });
        const elsewhere = yield* seedSandboxPerson("Walter Skinner");
        const sandboxCtx = yield* sandboxBrunoCtx;

        const people = yield* runZQL(
          storyQueries.waitingPeople.fn({
            args: { personIds: [dana, elsewhere] },
            ctx: sandboxCtx,
          }),
        );

        expect(people.map(({ id }) => id)).toStrictEqual([elsewhere]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
