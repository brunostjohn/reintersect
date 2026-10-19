import { Cause, Effect, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { defineEffectMutator } from "./client";
import { InvalidArgumentException } from "./errors";

type TransactionReason = "optimistic" | "rebase" | "authoritative";

class InaccessibleRow extends Schema.TaggedError<InaccessibleRow>()("InaccessibleRow", {}) {}

const missingRowMutator = defineEffectMutator(Schema.Struct({}), () =>
  Effect.fail(new Cause.NoSuchElementException()),
);
const inaccessibleRowMutator = defineEffectMutator(Schema.Struct({}), () =>
  Effect.fail(new InaccessibleRow()),
);

const run = (mutator: Pick<typeof missingRowMutator, "fn">, reason: TransactionReason) =>
  mutator.fn({
    args: {},
    ctx: { memberId: "member", orgId: "org", userId: "user" } as never,
    tx: {
      location: reason === "authoritative" ? "server" : "client",
      clientID: "client",
      mutationID: 1,
      reason,
      mutate: {},
    } as never,
  });

describe("defineEffectMutator", () => {
  it.each(["optimistic", "authoritative"] as const)(
    "preserves validation failures on the %s run",
    async (reason) => {
      const error = new InvalidArgumentException({
        argumentName: "content",
        message: "The quoted text has changed. Select it again.",
      });
      const mutator = defineEffectMutator(Schema.Struct({}), () => Effect.fail(error));

      await expect(run(mutator, reason)).rejects.toMatchObject({
        message: error.message,
        details: { _tag: error._tag, argumentName: "content", message: error.message },
      });
    },
  );

  it("drops a missing-row precondition while the client rebases", async () => {
    await expect(run(missingRowMutator, "rebase")).resolves.toBeUndefined();
  });

  it("drops an access precondition while the client rebases", async () => {
    await expect(run(inaccessibleRowMutator, "rebase")).resolves.toBeUndefined();
  });

  it("still fails a precondition on the optimistic run", async () => {
    await expect(run(missingRowMutator, "optimistic")).rejects.toThrow(
      "Unexpected mutation failure",
    );
    await expect(run(inaccessibleRowMutator, "optimistic")).rejects.toThrow(
      "Unexpected mutation failure",
    );
  });

  it("still fails a precondition on the authoritative run", async () => {
    await expect(run(missingRowMutator, "authoritative")).rejects.toThrow(
      "Unexpected mutation failure",
    );
    await expect(run(inaccessibleRowMutator, "authoritative")).rejects.toThrow(
      "Unexpected mutation failure",
    );
  });
});
