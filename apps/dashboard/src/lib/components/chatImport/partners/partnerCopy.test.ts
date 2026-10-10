import { describe, expect, it } from "vitest";
import { connectNoteLine, partnerName, partnersCtaLabel } from "./partnerCopy";

describe("partnerName", () => {
  it("falls back to another company and counts extra teams", () => {
    expect(partnerName({ name: "Globex", others: 0 })).toBe("Globex");
    expect(partnerName({ name: "Initech", others: 1 })).toBe("Initech and 1 other");
    expect(partnerName({ name: null, others: 2 })).toBe("Another company and 2 others");
  });
});

describe("connectNoteLine", () => {
  it("says why a shared channel won't connect", () => {
    expect(connectNoteLine("shares")).toBe(
      "Shares a circle with other channels, so it won't connect",
    );
    expect(connectNoteLine("folded")).toBe("Imported as archive history, so it can't connect");
    expect(connectNoteLine("left")).toBe("Stays in Slack, so it won't connect");
  });
});

describe("partnersCtaLabel", () => {
  it("counts the channels it connects", () => {
    expect(partnersCtaLabel(0)).toBe("Continue without connecting");
    expect(partnersCtaLabel(1)).toBe("Connect 1 channel");
    expect(partnersCtaLabel(3)).toBe("Connect 3 channels");
  });
});
