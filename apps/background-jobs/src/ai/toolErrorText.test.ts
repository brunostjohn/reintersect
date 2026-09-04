import { Effect, Runtime } from "effect";
import { describe, expect, it } from "vitest";
import { CodingActionableError, CodingTurnIncompleteError } from "#ai/tools/coding/errors";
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

const rejectionOf = (effect: Effect.Effect<never, unknown>) =>
  Effect.runPromise(effect).then(
    () => {
      throw new Error("expected the effect to reject");
    },
    (error: unknown) => error,
  );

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

  it("stays generic for other tagged failures", () => {
    const wire = JSON.stringify({ error: { _tag: "SomethingElse", message: "nope" } });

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
