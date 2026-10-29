import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { addHistory, indexed, passContext, sentence } from "#stories/write/testFixtures";
import { proseProblems } from "./prose.ts";

const ctx = passContext({
  sourceTitles: [
    "Billing revamp",
    "Pricing page",
    "Stripe migration",
    "Invoice emails",
    "Mobile app",
  ],
});

const check = (text: string) =>
  Array.map(
    proseProblems(ctx, indexed(addHistory({ sentences: [sentence(text, "e1")] }))),
    ({ kind }) => kind,
  );

describe("proseProblems", () => {
  it("flags a sentence that only lists 4 or more conversation titles", () => {
    expect(
      check(
        "Four threads touch this: Billing revamp, Pricing page, Stripe migration and Invoice emails.",
      ),
    ).toStrictEqual(["titleList"]);
    expect(
      check("billing revamp, pricing page, stripe migration and invoice emails."),
    ).toStrictEqual(["titleList"]);
  });

  it("accepts a sentence that says something across the titles", () => {
    expect(
      check(
        "Billing revamp moved to Doing once the team agreed that Pricing page, Stripe migration and Invoice emails ship together next week.",
      ),
    ).toStrictEqual([]);
  });

  it("accepts a list of fewer than 4 titles", () => {
    expect(check("Billing revamp, Pricing page and Stripe migration.")).toStrictEqual([]);
  });
});
