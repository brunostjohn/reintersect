/// <reference types="jest" />

import { keepLastWordsTogether } from "./noOrphan";

it("joins the last two words with a no-break space", () => {
  expect(keepLastWordsTogether("what is blocking each")).toBe("what is blocking each");
});

it("keeps trailing whitespace and punctuation with the last word", () => {
  expect(keepLastWordsTogether("Catch me up this week. ")).toBe("Catch me up this week. ");
});

it("leaves a single word and earlier line breaks alone", () => {
  expect(keepLastWordsTogether("Hello")).toBe("Hello");
  expect(keepLastWordsTogether("First line\nsecond")).toBe("First line\nsecond");
});
