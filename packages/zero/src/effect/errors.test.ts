import { assert, describe, expect, it } from "@effect/vitest";
import { ApplicationError } from "@reintersect/database/zero";
import {
  CircleChatUnavailableError,
  CircleKindLockedByConnectionError,
} from "@reintersect/effect/errors";
import { Cause, Exit, FiberId, Option, Schema } from "effect";
import { mutationFailure } from "#server/failure";
import {
  AlreadyExistsException,
  EveryoneCircleException,
  GenerationInProgressException,
  InternalServerError,
  InvalidArgumentException,
  MutationRejection,
  mutationError,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "./errors";

describe("mutationError", () => {
  it.each([
    new InvalidArgumentException({ argumentName: "content", message: "Select the quote again." }),
    new AlreadyExistsException({ entityName: "postDraft", message: "Draft id is not available" }),
    new NotAllowedException({ message: "You can only modify your own comments" }),
    new NoActionsOnYourselfException({ message: "Cannot remove yourself" }),
    new EveryoneCircleException({ message: "Everyone in the workspace stays in this circle" }),
    new GenerationInProgressException({ message: "A reply is already being generated" }),
    new CircleChatUnavailableError({
      teamId: "team",
      reason: "posts",
      message: "This circle is set to posts only",
    }),
    new CircleKindLockedByConnectionError({
      teamId: "team",
      requiredKind: "chat",
      message: "Connected circles stay chat while the connection is live",
    }),
  ])("preserves the safe $_tag payload and private Effect failure", (failure) => {
    const exit = Exit.fail(failure);
    assert(Exit.isFailure(exit));
    const error = mutationError(exit);

    expect(error).toBeInstanceOf(ApplicationError);
    expect(error.message).toBe(failure.message);
    expect(error).toHaveProperty("details", Schema.encodeSync(MutationRejection)(failure));
    expect(mutationFailure(error)).toEqual(Option.some(failure));
  });

  it("excludes unexpected fields from the wire payload", () => {
    const exit = Exit.fail(
      Object.assign(new NotAllowedException({ message: "Not allowed" }), {
        privateData: "secret",
        cause: new Error("private infrastructure failure"),
      }),
    );
    assert(Exit.isFailure(exit));
    const error = mutationError(exit);

    expect(error).toHaveProperty("details", {
      _tag: "NotAllowedException",
      message: "Not allowed",
    });
  });

  it("identifies interruption without exposing its cause", () => {
    const exit = Exit.interrupt(FiberId.none);
    assert(Exit.isFailure(exit));
    const error = mutationError(exit);

    expect(error.message).toBe("Mutation interrupted");
    expect(error.cause).toBe(exit);
    expect(error).not.toHaveProperty("details");
  });

  it.each([
    Exit.fail(new InternalServerError({ message: "private database details" })),
    Exit.fail(new Error("private infrastructure failure")),
    Exit.die(new InvalidArgumentException({ argumentName: "secret", message: "a defect" })),
    Exit.failCause(
      Cause.parallel(
        Cause.fail(new NotAllowedException({ message: "Not allowed" })),
        Cause.die(new Error("private defect")),
      ),
    ),
  ])("keeps internal failures and defects generic", (exit) => {
    assert(Exit.isFailure(exit));
    const error = mutationError(exit);

    expect(error).not.toBeInstanceOf(ApplicationError);
    expect(error.message).toBe(
      Cause.isDie(exit.cause) ? "Unexpected mutation defect" : "Unexpected mutation failure",
    );
    expect(error).not.toHaveProperty("details");
    expect(error.cause).toBe(exit);
  });
});
