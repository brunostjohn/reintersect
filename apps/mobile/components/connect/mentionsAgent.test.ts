/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { htmlMentionsAgent } from "./mentionsAgent";

const mention = (id: string, type: string, text: string) =>
  `<mention text="${text}" indicator="@" data-id="${id}" data-mention-type="${type}">${text}</mention>`;

it("finds a Reintersect mention in the composer html", () => {
  expect(
    htmlMentionsAgent(`<p>Hey ${mention("reintersect", "reintersect", "@Reintersect")} sum up</p>`),
  ).toBe(true);
});

it("ignores people mentions and plain text naming Reintersect", () => {
  expect(htmlMentionsAgent(`<p>${mention("member-1", "person", "@Ada Lovelace")}</p>`)).toBe(false);
  expect(htmlMentionsAgent("<p>Ask Reintersect later</p>")).toBe(false);
  expect(htmlMentionsAgent("")).toBe(false);
});
