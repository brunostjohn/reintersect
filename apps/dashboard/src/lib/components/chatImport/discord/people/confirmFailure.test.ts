import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { pairingFailureLine } from "./confirmFailure";

const stateError = (expected: string) => ({
  _tag: "EffectQueryFailure",
  failure: { _tag: "ChatImportStateError", expected },
});

describe("pairingFailureLine", () => {
  it("explains a pairing the server refused", () => {
    expect(pairingFailureLine(stateError("matchable person"))).toEqual(
      Option.some(
        "One of your pairings no longer works. Check who's already here, then try again.",
      ),
    );
  });

  it("leaves every other failure to the generic line", () => {
    expect(pairingFailureLine(stateError("people"))).toEqual(Option.none());
    expect(pairingFailureLine({ _tag: "EffectQueryDefect" })).toEqual(Option.none());
  });
});
