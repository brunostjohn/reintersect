import type { OpenExternalItem } from "#people/openExternalItems";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { detectExternalKept } from "./externalKept";

const ITEMS: ReadonlyArray<OpenExternalItem> = [
  {
    target: "promise",
    id: "promise-1",
    personId: "person-sam",
    text: "Send the security questionnaire",
  },
  { target: "wait", id: "wait-1", personId: "person-sam", text: "Share the pilot budget numbers" },
];

describe("detectExternalKept", () => {
  it("closes the item an outside speaker says is done", () => {
    expect(
      Option.map(
        detectExternalKept({
          items: ITEMS,
          text: "I sent the security questionnaire over this morning",
        }),
        ({ id }) => id,
      ),
    ).toStrictEqual(Option.some("promise-1"));
  });

  it("closes nothing for a line that only mentions the subject", () => {
    expect(
      detectExternalKept({ items: ITEMS, text: "the security questionnaire is long" }),
    ).toStrictEqual(Option.none());
  });
});
