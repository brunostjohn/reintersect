import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { callsCommandWithModel, callsCommandWithoutModel } from "./commands";

describe("calls eval CLI routing", () => {
  it("keeps both validations model free", () => {
    expect(Option.isSome<unknown>(callsCommandWithoutModel("validate", ["fixtures"]))).toBe(true);
    expect(Option.isSome<unknown>(callsCommandWithoutModel("live-validate", ["live"]))).toBe(true);
    expect(Option.isSome<unknown>(callsCommandWithoutModel("live-validate", []))).toBe(false);
    expect(Option.isSome<unknown>(callsCommandWithModel("live-validate", ["live"]))).toBe(false);
    expect(Option.isSome<unknown>(callsCommandWithoutModel("live", ["live"]))).toBe(false);
  });

  it("routes live runs with a bounded run count and a provider model id", () => {
    expect(Option.isSome<unknown>(callsCommandWithModel("live", ["live"]))).toBe(true);
    expect(
      Option.isSome<unknown>(
        callsCommandWithModel("live", [
          "live",
          "--runs=5",
          "--model=openai/gpt-5.6-terra",
          "--out=report.json",
        ]),
      ),
    ).toBe(true);
    expect(Option.isSome<unknown>(callsCommandWithModel("live", []))).toBe(false);
    expect(Option.isSome<unknown>(callsCommandWithModel("live", ["--runs=3"]))).toBe(false);
    expect(Option.isSome<unknown>(callsCommandWithModel("live", ["live", "--runs=0"]))).toBe(false);
    expect(Option.isSome<unknown>(callsCommandWithModel("live", ["live", "--runs=11"]))).toBe(
      false,
    );
    expect(Option.isSome<unknown>(callsCommandWithModel("live", ["live", "--model"]))).toBe(false);
  });

  it("routes the echo replay model free and only with a call", () => {
    expect(
      Option.isSome<unknown>(
        callsCommandWithoutModel("echo-replay", ["call-1", "--topics=pricing|launch"]),
      ),
    ).toBe(true);
    expect(Option.isSome<unknown>(callsCommandWithoutModel("echo-replay", []))).toBe(false);
    expect(Option.isSome<unknown>(callsCommandWithModel("echo-replay", ["call-1"]))).toBe(false);
  });

  it("keeps summarize model backed", () => {
    expect(Option.isSome<unknown>(callsCommandWithModel("summarize", ["fixtures"]))).toBe(true);
    expect(Option.isSome<unknown>(callsCommandWithoutModel("summarize", ["fixtures"]))).toBe(false);
  });
});
