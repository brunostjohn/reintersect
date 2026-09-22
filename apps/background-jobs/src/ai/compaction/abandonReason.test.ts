import { Cause, FiberId } from "effect";
import { describe, expect, it } from "vitest";
import { abandonReasonOf } from "./abandonReason";

describe("abandonReasonOf", () => {
  it("names an interrupted attempt", () => {
    expect(abandonReasonOf(Cause.interrupt(FiberId.none))).toBe("interrupted");
  });

  it("names a summarizer that ran out of time", () => {
    expect(abandonReasonOf(Cause.fail(new Cause.TimeoutException()))).toBe("timed_out");
  });

  it("names any other failure as a summarizer failure", () => {
    expect(abandonReasonOf(Cause.fail(new Error("provider down")))).toBe("summarizer_failed");
    expect(abandonReasonOf(Cause.die(new Error("database gone")))).toBe("summarizer_failed");
  });
});
