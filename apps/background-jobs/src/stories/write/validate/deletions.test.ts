import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { addHistory, indexed, passContext, sentence, utc } from "#stories/write/testFixtures";
import { deletionProblems } from "./deletions.ts";

const LONG = "We moved the mobile launch to Friday so the review can finish first.";

const ctx = passContext({
  deletedSentences: [
    { text: "The launch moved to Friday after the review.", at: utc("2026-10-22T09:00:00.000Z") },
    { text: LONG, at: utc("2026-10-22T09:00:00.000Z") },
  ],
});

const check = (text: string, ...cite: ReadonlyArray<string>) =>
  Array.map(
    deletionProblems(ctx, indexed(addHistory({ sentences: [sentence(text, ...cite)] }))),
    ({ kind }) => kind,
  );

describe("deletionProblems", () => {
  it("flags a sentence a person deleted when it cites nothing newer than the deletion", () => {
    expect(check("The launch moved to Friday after the review!", "a1")).toStrictEqual([
      "resurrectsDeletion",
    ]);
  });

  it("flags a close rewording of a deleted sentence", () => {
    expect(
      check("We moved the mobile launch to Friday so the review can finish early.", "a1"),
    ).toStrictEqual(["resurrectsDeletion"]);
  });

  it("allows it back when it cites evidence newer than the deletion", () => {
    expect(check("The launch moved to Friday after the review.", "e1")).toStrictEqual([]);
  });

  it("leaves different sentences alone", () => {
    expect(check("The launch moved to Monday after the review.", "a1")).toStrictEqual([]);
    expect(check("Design signed off on the onboarding flow.", "a1")).toStrictEqual([]);
  });
});
