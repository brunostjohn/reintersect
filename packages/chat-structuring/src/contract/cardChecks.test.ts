import { describe, expect, it } from "vitest";
import {
  cardLineViolations,
  cardTitleViolations,
  isTitleCase,
  restatesTitle,
  titleOverlap,
} from "./cardChecks.ts";

describe("card title checks", () => {
  it("accepts a specific sentence-case title", () => {
    expect(cardTitleViolations("Webhook retries for Fieldwork")).toEqual([]);
    expect(cardTitleViolations("Retry schedule and the API pool on Railway")).toEqual([]);
  });

  it("flags title case, a trailing period, dashes, quotes and length", () => {
    expect(isTitleCase("Webhook Retry Schedule For Fieldwork")).toBe(true);
    expect(cardTitleViolations("Webhook Retry Schedule For Fieldwork")).toEqual(["titleCase"]);
    expect(cardTitleViolations("Retry webhooks for a day.")).toEqual(["trailingPeriod"]);
    expect(cardTitleViolations("Retries — then dead letter")).toEqual(["dash"]);
    expect(cardTitleViolations('"Webhook retries"')).toEqual(["quoted"]);
    expect(cardTitleViolations("a".repeat(61))).toEqual(["tooLong"]);
    expect(cardTitleViolations("   ")).toEqual(["empty"]);
  });

  it("lets acronyms and small words through", () => {
    expect(isTitleCase("API limits for Bramble")).toBe(false);
  });
});

describe("card line checks", () => {
  it("accepts a line of up to 90 characters on one line", () => {
    expect(
      cardLineViolations("Kai is moving the from address back to the verified domain"),
    ).toEqual([]);
    expect(cardLineViolations("b".repeat(90))).toEqual([]);
  });

  it("flags long, multi-line and dashed lines", () => {
    expect(cardLineViolations("b".repeat(91))).toEqual(["tooLong"]);
    expect(cardLineViolations("Kai fixed it\nTheo is testing")).toEqual(["multiline"]);
    expect(cardLineViolations("Kai fixed it – Theo is testing")).toEqual(["dash"]);
  });
});

describe("lines that restate the title", () => {
  const title = "CI billing outage delays launch";

  it("flags a line that repeats most of the title's words", () => {
    const line = "CI billing outage puts launch at risk; Austin Powers' response is pending";

    expect(titleOverlap(line, title)).toBeCloseTo(0.8);
    expect(cardLineViolations(line, title)).toEqual(["restatesTitle"]);
  });

  it("flags a line that opens the way the title does", () => {
    expect(
      restatesTitle(
        "Pricing page copy waits on Bruno's sign off before Friday",
        "Pricing page copy, hero art, testimonials and the FAQ",
      ),
    ).toBe(true);
  });

  it("accepts a line that says what the title doesn't", () => {
    const line = "Waiting on Austin to confirm the new card before Friday";

    expect(titleOverlap(line, title)).toBe(0);
    expect(cardLineViolations(line, title)).toEqual([]);
  });

  it("lets one shared word through and ignores small words and plurals", () => {
    expect(restatesTitle("Kai is testing the billing fix", title)).toBe(false);
    expect(restatesTitle("Outages keep delaying it while Kai tests", title)).toBe(false);
    expect(restatesTitle("Billing outages hold the launch", title)).toBe(true);
  });

  it("checks nothing without a title", () => {
    expect(cardLineViolations("CI billing outage delays launch")).toEqual([]);
    expect(cardLineViolations("Kai fixed it", "")).toEqual([]);
  });
});
