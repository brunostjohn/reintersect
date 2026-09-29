import { describe, expect, it } from "@effect/vitest";
import { scrubDashes } from "#voice/scrub";

describe("scrubDashes", () => {
  it("turns a spaced em or en dash into a comma", () => {
    expect(scrubDashes("The deploy \u2014 which failed \u2014 is back")).toBe(
      "The deploy, which failed, is back",
    );
    expect(scrubDashes("Staging first \u2013 then prod")).toBe("Staging first, then prod");
  });

  it("turns a spaced double hyphen into a comma", () => {
    expect(scrubDashes("Staging first -- then prod")).toBe("Staging first, then prod");
  });

  it("does not double a comma that already sits before the dash", () => {
    expect(scrubDashes("Staging first, \u2014 then prod")).toBe("Staging first, then prod");
  });

  it("turns any other em or en dash into a hyphen", () => {
    expect(scrubDashes("It takes 10\u201320 minutes, deploy\u2014again")).toBe(
      "It takes 10-20 minutes, deploy-again",
    );
  });

  it("leaves hyphens, spaced single hyphens and line breaks alone", () => {
    expect(scrubDashes("A deploy-time check - maybe")).toBe("A deploy-time check - maybe");
    expect(scrubDashes("line one\nline two")).toBe("line one\nline two");
  });
});
