import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  seedExternalWait,
  seedPerson,
  seedPersonPromise,
  seedPrivateVoiceCircle,
} from "#__test__/index";
import { conversationClientMutators, personPromiseClientMutators } from "#mutations/index";

describe("[zero.client] conversation.resolveExternalWait", () => {
  it.effect(
    "closes the wait once, by hand",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const { waitId } = yield* seedExternalWait({ personId });

        yield* runMutator(conversationClientMutators.resolveExternalWait, {
          args: { id: waitId, resolution: "manual" },
          ctx: BRUNO_CTX,
        });

        const first = yield* db.conversationExternalWait.findUniqueOrThrow({
          where: { id: waitId },
        });

        yield* runMutator(conversationClientMutators.resolveExternalWait, {
          args: { id: waitId, resolution: "dismissed" },
          ctx: FABIA_CTX,
        });

        const second = yield* db.conversationExternalWait.findUniqueOrThrow({
          where: { id: waitId },
        });

        expect(first).toMatchObject({ resolution: "manual", resolvedById: BRUNO_MEMBER_ID });
        expect(second.resolution).toBe("manual");
        expect(second.resolvedAt).toStrictEqual(first.resolvedAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a wait in a circle the caller isn't in",
    Effect.fn(
      function* () {
        const teamId = yield* seedPrivateVoiceCircle;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const { waitId } = yield* seedExternalWait({ teamId, personId });

        const result = yield* runMutator(conversationClientMutators.resolveExternalWait, {
          args: { id: waitId, resolution: "manual" },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] personPromise.resolve", () => {
  it.effect(
    "marks a promise kept, or dropped when dismissed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const kept = yield* seedPersonPromise({ personId });
        const dropped = yield* seedPersonPromise({ personId });

        yield* runMutator(personPromiseClientMutators.resolve, {
          args: { id: kept, resolution: "manual" },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(personPromiseClientMutators.resolve, {
          args: { id: dropped, resolution: "dismissed" },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.personPromise.findUniqueOrThrow({ where: { id: kept } })).toMatchObject({
          status: "kept",
          resolution: "manual",
          resolvedById: BRUNO_MEMBER_ID,
        });
        expect(yield* db.personPromise.findUniqueOrThrow({ where: { id: dropped } })).toMatchObject(
          { status: "dropped", resolution: "dismissed" },
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the member it is owed to close a promise outside any circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const id = yield* seedPersonPromise({
          personId,
          teamId: null,
          owedToMemberId: BRUNO_MEMBER_ID,
        });

        const byOther = yield* runMutator(personPromiseClientMutators.resolve, {
          args: { id, resolution: "manual" },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        yield* runMutator(personPromiseClientMutators.resolve, {
          args: { id, resolution: "manual" },
          ctx: BRUNO_CTX,
        });

        expect(byOther).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect((yield* db.personPromise.findUniqueOrThrow({ where: { id } })).status).toBe("kept");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
