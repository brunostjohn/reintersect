import { TypeValidationError } from "@ai-sdk/provider";
import { InvalidToolInputError } from "ai";
import { Effect, Runtime, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { CodingActionableError, CodingTurnIncompleteError } from "#ai/tools/coding/errors";
import { ToolExecutionFailedError } from "#ai/tools/lib";
import { MEMORY_POLICY_GUIDANCE } from "#ai/tools/memoryLib";
import { Remember } from "#ai/tools/remember";
import { GENERIC_STREAM_ERROR_TEXT, streamErrorMessage } from "./toolErrorText";

const actionableWire = JSON.stringify({
  error: new CodingActionableError({
    code: "STALE_FILE",
    message: "The file changed since you last read it.",
    path: "src/index.ts",
    expectedHash: "abc",
    currentHash: "def",
    suggestedRecovery: "Read the file again before editing.",
  }).toJSON(),
});

const toolFailureWire = (failure: ToolExecutionFailedError) =>
  JSON.stringify({ error: failure.toJSON() });

const rejectionOf = (effect: Effect.Effect<never, unknown>) =>
  Effect.runPromise(effect).then(
    () => {
      throw new Error("expected the effect to reject");
    },
    (error: unknown) => error,
  );

const invalidRememberInput = async (input: unknown) => {
  const validation = await Schema.standardSchemaV1(Remember.parametersSchema)["~standard"].validate(
    input,
  );

  return new InvalidToolInputError({
    toolName: "Remember",
    toolInput: JSON.stringify(input),
    cause: new TypeValidationError({ value: input, cause: validation.issues }),
  });
};

describe("streamErrorMessage", () => {
  it("forwards a coding actionable failure verbatim", () => {
    expect(streamErrorMessage(new Error(actionableWire))).toBe(actionableWire);
  });

  it("unwraps a FiberFailure raised by a died coding tool", async () => {
    const rejection = await rejectionOf(Effect.die(new Error(actionableWire)));

    expect(Runtime.isFiberFailure(rejection)).toBe(true);
    expect(streamErrorMessage(rejection)).toBe(actionableWire);
  });

  it("keeps the coding turn incomplete message", async () => {
    const incomplete = new CodingTurnIncompleteError({ message: "Commit before finishing." });
    const rejection = await rejectionOf(Effect.fail(incomplete));

    expect(streamErrorMessage(incomplete)).toBe("Commit before finishing.");
    expect(streamErrorMessage(rejection)).toBe("Commit before finishing.");
  });

  it("hands the model the guidance a refused memory tool wrote", async () => {
    const refusal = new ToolExecutionFailedError({
      guidance: MEMORY_POLICY_GUIDANCE.dueOnUnsupported,
      message: MEMORY_POLICY_GUIDANCE.dueOnUnsupported,
    });
    const wire = toolFailureWire(refusal);

    expect(streamErrorMessage(new Error(wire))).toBe(MEMORY_POLICY_GUIDANCE.dueOnUnsupported);
    expect(streamErrorMessage(await rejectionOf(Effect.die(new Error(wire))))).toBe(
      MEMORY_POLICY_GUIDANCE.dueOnUnsupported,
    );
  });

  it("prefers guidance over the message and falls back to the message", () => {
    const guided = JSON.stringify({
      error: { _tag: "ToolExecutionFailedError", guidance: "Name the Circle.", message: "Failed." },
    });
    const messageOnly = JSON.stringify({
      error: { _tag: "CodingRepositoryNotFoundError", message: "That repository isn't open." },
    });

    expect(streamErrorMessage(new Error(guided))).toBe("Name the Circle.");
    expect(streamErrorMessage(new Error(messageOnly))).toBe("That repository isn't open.");
  });

  it("names the parameter a strict tool call got wrong", async () => {
    const invalid = await invalidRememberInput({
      text: "Bruno ships on Thursday.",
      kind: "commitment",
      scope: "everyone",
    });

    expect(streamErrorMessage(invalid)).toContain("Invalid input for Remember.");
    expect(streamErrorMessage(invalid)).toContain("scope");
  });

  it("stays generic for a tagged failure with nothing to say", () => {
    const wire = JSON.stringify({ error: { _tag: "SomethingElse" } });

    expect(streamErrorMessage(new Error(wire))).toBe(GENERIC_STREAM_ERROR_TEXT);
  });

  it("stays generic for plain errors, strings, and malformed JSON", async () => {
    expect(streamErrorMessage(new Error("boom"))).toBe(GENERIC_STREAM_ERROR_TEXT);
    expect(streamErrorMessage("boom")).toBe(GENERIC_STREAM_ERROR_TEXT);
    expect(streamErrorMessage(new Error('{"error":'))).toBe(GENERIC_STREAM_ERROR_TEXT);
    expect(streamErrorMessage(undefined)).toBe(GENERIC_STREAM_ERROR_TEXT);
    expect(streamErrorMessage(await rejectionOf(Effect.die("boom")))).toBe(
      GENERIC_STREAM_ERROR_TEXT,
    );
  });
});
