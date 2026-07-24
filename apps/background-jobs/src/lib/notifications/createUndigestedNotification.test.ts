import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Schema } from "effect";
import { createUndigestedNotification } from "./createUndigestedNotification";

interface RunnableNotification {
  run: (payload: object, context: object) => Effect.Effect<void>;
}

describe("createUndigestedNotification", () => {
  it.effect("requires a stable id for ephemeral delivery", () =>
    Effect.gen(function* () {
      const notification = createUndigestedNotification({
        id: "ephemeral-without-id",
        payload: Schema.Struct({}),
        ephemeral: true,
        membersToNotify: () => Effect.succeed(["member-id"]),
        create: () =>
          Effect.succeed({
            avatar: undefined,
            body: "Transient body",
            data: {},
            deleteKeys: [],
            readKeys: [],
            subject: "Transient subject",
            tags: [],
          }),
      });

      // The invariant defects before transport services are acquired. Narrow
      // the generic worker environment so this test exercises that boundary
      // without constructing the entire background-jobs application layer.
      const runnable = notification as unknown as RunnableNotification;
      const exit = yield* runnable.run({}, {}).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(Cause.pretty(exit.cause)).toContain(
          'Ephemeral notification "ephemeral-without-id" must return a stable ephemeralId',
        );
      }
    }),
  );
});
