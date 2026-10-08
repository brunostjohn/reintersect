/// <reference types="jest" />

import { highlightTokens, matchedSnippet, tokensBefore, tokensText } from "./highlight";

it("marks every matched span in a title without trimming it", () => {
  const tokens = highlightTokens({
    text: "Launch plan review",
    matches: [
      { start: 7, length: 4 },
      { start: 0, length: 6 },
    ],
  });

  expect(tokens.filter((token) => token.highlighted).map((token) => token.text)).toEqual([
    "Launch",
    "plan",
  ]);
  expect(tokensText(tokens)).toBe("Launch plan review");
});

it("trims a long snippet to a word boundary before the first match", () => {
  const text = `${"lead ".repeat(30)}the decision landed`;
  const snippet = matchedSnippet(
    { text, _matchesPosition: { text: [{ start: 154, length: 8 }] } },
    ["text"],
  );

  expect(snippet?.[0]?.text).toBe("…");
  expect(snippet?.find((token) => token.highlighted)?.text).toBe("decision");
  expect(tokensText(snippet ?? []).startsWith("…lead")).toBe(true);
});

it("skips snippets when no field matched", () => {
  expect(matchedSnippet({ text: "Nothing here" }, ["text"])).toBeUndefined();
});

it("reads Meilisearch byte offsets as UTF-8 so matches after multibyte text stay aligned", () => {
  const text = "It’s Austin’s call — Austin";
  const tokens = highlightTokens({
    text,
    matches: [
      { start: 7, length: 6 },
      { start: 27, length: 6 },
    ],
  });

  expect(tokens.filter((token) => token.highlighted).map((token) => token.text)).toEqual([
    "Austin",
    "Austin",
  ]);
  expect(tokensText(tokens)).toBe(text);
});

it("widens a partial or typo match to the whole word it sits in", () => {
  const tokens = highlightTokens({
    text: "Fair hit, retract the number for Austin's retrospective",
    matches: [
      { start: 10, length: 5 },
      { start: 33, length: 6 },
      { start: 42, length: 5 },
    ],
  });

  expect(tokens.filter((token) => token.highlighted).map((token) => token.text)).toEqual([
    "retract",
    "Austin",
    "retrospective",
  ]);
});

it("keeps the highlighted spans that sit before a cut", () => {
  const tokens = highlightTokens({
    text: "Ask Aaron about the Aaron rollout",
    matches: [
      { start: 4, length: 5 },
      { start: 20, length: 5 },
    ],
  });

  expect(tokensBefore(tokens, 15)).toEqual([
    { start: 0, text: "Ask ", highlighted: false },
    { start: 4, text: "Aaron", highlighted: true },
    { start: 9, text: " about", highlighted: false },
  ]);
  expect(tokensText(tokensBefore(tokens, 22))).toBe("Ask Aaron about the Aa");
});
