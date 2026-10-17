import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { personPinServerMutators } from "#mutations/server/personPin";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const capturedEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents);

describe("[zero.server] personPin", () => {
  it.effect(
    "captures pin, move and unpin once each",
    Effect.fn(
      function* () {
        yield* runMutator(personPinServerMutators.pin, {
          args: { id: createId(), personId: FABIA_MEMBER_ID, position: "a0" },
          ctx: bruno,
        });
        yield* runMutator(personPinServerMutators.pin, {
          args: { id: createId(), personId: FABIA_MEMBER_ID, position: "a0" },
          ctx: bruno,
        });
        yield* runMutator(personPinServerMutators.move, {
          args: {
            personId: FABIA_MEMBER_ID,
            position: "a1",
            beforePersonId: null,
            afterPersonId: null,
            method: "menu",
          },
          ctx: bruno,
        });
        yield* runMutator(personPinServerMutators.unpin, {
          args: { personId: FABIA_MEMBER_ID },
          ctx: bruno,
        });
        yield* runMutator(personPinServerMutators.unpin, {
          args: { personId: FABIA_MEMBER_ID },
          ctx: bruno,
        });

        const captures = yield* capturedEvents;

        expect(Array.map(captures, ({ event }) => event)).toStrictEqual([
          "person_pinned",
          "person_pin_moved",
          "person_unpinned",
        ]);
        expect(captures[0]?.properties).toMatchObject({
          target_member_id: FABIA_MEMBER_ID,
          pin_count: 1,
        });
        expect(captures[1]?.properties).toMatchObject({ method: "menu" });
        expect(captures[2]?.properties).toMatchObject({ pin_count: 0 });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures nothing when the pin is refused",
    Effect.fn(
      function* () {
        const result = yield* runMutator(personPinServerMutators.pin, {
          args: { id: createId(), personId: BRUNO_MEMBER_ID, position: "a0" },
          ctx: bruno,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(yield* capturedEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
