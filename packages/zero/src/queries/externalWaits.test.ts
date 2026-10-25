import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  seedExternalWait,
  seedPerson,
  seedPrivateVoiceCircle,
} from "#__test__/index";
import { circleChatQueries } from "#queries/circleChat";
import { externalWaitQueries } from "#queries/externalWaits";

describe("conversation.externalWaits", () => {
  it.effect(
    "lists the conversation's open waits with their person",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const { postId, waitId } = yield* seedExternalWait({ personId });

        const open = yield* runZQL(
          externalWaitQueries.externalWaits.fn({ args: { postId }, ctx: FABIA_CTX }),
        );

        yield* db.conversationExternalWait.update({
          where: { id: waitId },
          data: { resolvedAt: new Date(), resolution: "manual" },
        });

        const resolved = yield* runZQL(
          externalWaitQueries.externalWaits.fn({ args: { postId }, ctx: FABIA_CTX }),
        );

        expect(open.map(({ id, person }) => [id, person?.name])).toStrictEqual([
          [waitId, "Dana Scully"],
        ]);
        expect(resolved).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides waits in a circle the caller isn't in",
    Effect.fn(
      function* () {
        const teamId = yield* seedPrivateVoiceCircle;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const { postId } = yield* seedExternalWait({ teamId, personId });

        const forBruno = yield* runZQL(
          externalWaitQueries.externalWaits.fn({ args: { postId }, ctx: BRUNO_CTX }),
        );
        const forFabia = yield* runZQL(
          externalWaitQueries.externalWaits.fn({ args: { postId }, ctx: FABIA_CTX }),
        );

        expect(forBruno).toHaveLength(1);
        expect(forFabia).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("conversation.externalWaitsForPerson", () => {
  it.effect(
    "lists the person's open waits under each readable conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const otherId = yield* seedPerson({ name: "Fox Mulder" });
        const first = yield* seedExternalWait({ personId });
        const second = yield* seedExternalWait({ personId });
        const resolved = yield* seedExternalWait({ personId });

        yield* seedExternalWait({ personId: otherId });
        yield* db.conversationExternalWait.update({
          where: { id: resolved.waitId },
          data: { resolvedAt: new Date(), resolution: "manual" },
        });

        const cards = yield* runZQL(
          externalWaitQueries.externalWaitsForPerson.fn({ args: { personId }, ctx: FABIA_CTX }),
        );

        expect(cards.map(({ id }) => id).sort()).toStrictEqual(
          [first.postId, second.postId].sort(),
        );
        expect(cards.map(({ titleText }) => titleText)).toStrictEqual(["Pricing", "Pricing"]);
        expect(
          cards.flatMap(({ externalWaits }) =>
            externalWaits.map((wait) => [wait.personId, wait.person?.name]),
          ),
        ).toStrictEqual([
          [personId, "Dana Scully"],
          [personId, "Dana Scully"],
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides conversations in a circle the caller isn't in",
    Effect.fn(
      function* () {
        const teamId = yield* seedPrivateVoiceCircle;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const { postId } = yield* seedExternalWait({ teamId, personId });

        const forBruno = yield* runZQL(
          externalWaitQueries.externalWaitsForPerson.fn({ args: { personId }, ctx: BRUNO_CTX }),
        );
        const forFabia = yield* runZQL(
          externalWaitQueries.externalWaitsForPerson.fn({ args: { personId }, ctx: FABIA_CTX }),
        );

        expect(forBruno.map(({ id }) => id)).toStrictEqual([postId]);
        expect(forFabia).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("circle chat cards with external waits", () => {
  it.effect(
    "carries the open waits and their person on the stream card",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const { postId, waitId } = yield* seedExternalWait({ personId });

        const open = yield* runZQL(
          circleChatQueries.streamCard.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, postId },
            ctx: BRUNO_CTX,
          }),
        );

        yield* db.conversationExternalWait.update({
          where: { id: waitId },
          data: { resolvedAt: new Date(), resolution: "answered" },
        });

        const answered = yield* runZQL(
          circleChatQueries.streamCard.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, postId },
            ctx: BRUNO_CTX,
          }),
        );

        expect(open?.externalWaits.map(({ id, person }) => [id, person?.name])).toStrictEqual([
          [waitId, "Dana Scully"],
        ]);
        expect(answered?.externalWaits).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
