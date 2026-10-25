import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runTransaction,
  seedPerson,
} from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { peopleClientMutators } from "#mutations/index";

const readPerson = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.person.findUniqueOrThrow({ where: { id } }));

const seedSuggestion = Effect.fn("test.seedSuggestion")(function* (
  personAId: string,
  personBId: string,
) {
  const db = yield* PrismaService;

  const [left, right] = personAId < personBId ? [personAId, personBId] : [personBId, personAId];
  const suggestion = yield* db.personMergeSuggestion.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      personAId: left,
      personBId: right,
      reason: "voice",
      score: 0.7,
    },
  });

  return suggestion.id;
});

describe("[zero.client] people.createExternal", () => {
  it.effect(
    "stores a named external with a lowercase email",
    Effect.fn(
      function* () {
        const id = createId();

        yield* runMutator(peopleClientMutators.createExternal, {
          args: { id, name: "Dana Scully", email: "Dana@Acme.com", domain: "acme.com" },
          ctx: BRUNO_CTX,
        });

        expect(yield* readPerson(id)).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name: "Dana Scully",
          normalizedName: "dana scully",
          email: "dana@acme.com",
          domain: "acme.com",
          mergedIntoId: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] people.rename", () => {
  it.effect(
    "renames an external and refreshes the folded name",
    Effect.fn(
      function* () {
        const personId = yield* seedPerson({ name: "Dana" });

        yield* runMutator(peopleClientMutators.rename, {
          args: { personId, name: "Dana Scully" },
          ctx: FABIA_CTX,
        });

        expect(yield* readPerson(personId)).toMatchObject({
          name: "Dana Scully",
          normalizedName: "dana scully",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves a member's name to their profile",
    Effect.fn(
      function* () {
        const personId = yield* seedPerson({
          name: "Fabia",
          kind: "member",
          memberId: FABIA_MEMBER_ID,
        });

        const result = yield* runMutator(peopleClientMutators.rename, {
          args: { personId, name: "Someone else" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "A workspace member's name comes from their profile",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] people.merge", () => {
  it.effect(
    "tombstones the external and clears its suggestions",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const sourceId = yield* seedPerson({ name: "Dana S" });
        const targetId = yield* seedPerson({ name: "Dana Scully" });
        const suggestionId = yield* seedSuggestion(sourceId, targetId);

        yield* runMutator(peopleClientMutators.merge, {
          args: { sourceId, targetId },
          ctx: BRUNO_CTX,
        });

        expect((yield* readPerson(sourceId)).mergedIntoId).toBe(targetId);
        expect(
          yield* db.personMergeSuggestion.findUnique({ where: { id: suggestionId } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the member's person as the survivor",
    Effect.fn(
      function* () {
        const memberPersonId = yield* seedPerson({
          name: "Bruno",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });
        const externalId = yield* seedPerson({ name: "Bruno (guest)" });

        yield* runMutator(peopleClientMutators.merge, {
          args: { sourceId: memberPersonId, targetId: externalId },
          ctx: FABIA_CTX,
        });

        expect((yield* readPerson(externalId)).mergedIntoId).toBe(memberPersonId);
        expect((yield* readPerson(memberPersonId)).mergedIntoId).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to merge two members",
    Effect.fn(
      function* () {
        const brunoPersonId = yield* seedPerson({
          name: "Bruno",
          kind: "member",
          memberId: BRUNO_MEMBER_ID,
        });
        const fabiaPersonId = yield* seedPerson({
          name: "Fabia",
          kind: "member",
          memberId: FABIA_MEMBER_ID,
        });

        const result = yield* runMutator(peopleClientMutators.merge, {
          args: { sourceId: brunoPersonId, targetId: fabiaPersonId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Two workspace members can't be merged" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a merge into a person that was already merged away",
    Effect.fn(
      function* () {
        const rootId = yield* seedPerson({ name: "Dana Scully" });
        const tombstoneId = yield* seedPerson({ name: "Dana S", mergedIntoId: rootId });

        const result = yield* runMutator(peopleClientMutators.merge, {
          args: { sourceId: rootId, targetId: tombstoneId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "These are already the same person",
              argumentName: "targetId",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] people.dismissMerge", () => {
  it.effect(
    "records who dismissed the suggestion",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const suggestionId = yield* seedSuggestion(
          yield* seedPerson({ name: "Dana" }),
          yield* seedPerson({ name: "Dana Scully" }),
        );

        yield* runMutator(peopleClientMutators.dismissMerge, {
          args: { id: suggestionId },
          ctx: FABIA_CTX,
        });

        const suggestion = yield* db.personMergeSuggestion.findUniqueOrThrow({
          where: { id: suggestionId },
        });

        expect(suggestion.dismissedById).toBe(FABIA_MEMBER_ID);
        expect(suggestion.dismissedAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] people.forgetVoice", () => {
  it.effect(
    "lets only a member forget their own voice",
    Effect.fn(
      function* () {
        const personId = yield* seedPerson({
          name: "Fabia",
          kind: "member",
          memberId: FABIA_MEMBER_ID,
        });

        const byOther = yield* runMutator(peopleClientMutators.forgetVoice, {
          args: { personId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const byOwner = yield* runTransaction(
          peopleClientMutators.forgetVoice.effect({ args: { personId }, ctx: FABIA_CTX }),
        );

        expect(byOther).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Only a member can forget their own voice" }),
          ),
        );
        expect(byOwner).toStrictEqual({ personId, scope: "self" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "forgets an external's voice on someone else's behalf",
    Effect.fn(
      function* () {
        const rootId = yield* seedPerson({ name: "Dana Scully" });
        const mergedId = yield* seedPerson({ name: "Dana S", mergedIntoId: rootId });

        const result = yield* runTransaction(
          peopleClientMutators.forgetVoice.effect({ args: { personId: mergedId }, ctx: BRUNO_CTX }),
        );

        expect(result).toStrictEqual({ personId: rootId, scope: "other" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
