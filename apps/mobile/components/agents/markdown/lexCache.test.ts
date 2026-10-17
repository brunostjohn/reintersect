/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { LEX_CACHE_LIMIT, lexSettledMarkdown } from "./lexCache";
import { lexAgentMarkdown } from "./lexer";

jest.mock("./lexer", () => ({
  lexAgentMarkdown: jest.fn((content: string) => [{ type: "text", raw: content }]),
}));

const lexer = jest.mocked(lexAgentMarkdown);

describe("lexSettledMarkdown", () => {
  beforeEach(() => {
    lexer.mockClear();
  });

  it("lexes a message once and hands back the same tokens on the next mount", () => {
    const first = lexSettledMarkdown("a settled reply");
    const second = lexSettledMarkdown("a settled reply");

    expect(second).toBe(first);
    expect(lexer).toHaveBeenCalledTimes(1);
  });

  it("forgets the least recently used message past the limit", () => {
    const kept = lexSettledMarkdown("kept");

    Array.from({ length: LEX_CACHE_LIMIT - 1 }, (_, index) =>
      lexSettledMarkdown(`filler ${index}`),
    );
    expect(lexSettledMarkdown("kept")).toBe(kept);

    lexSettledMarkdown("one more");
    lexer.mockClear();

    expect(lexSettledMarkdown("kept")).toBe(kept);
    expect(lexer).not.toHaveBeenCalled();
    lexSettledMarkdown("filler 0");
    expect(lexer).toHaveBeenCalledTimes(1);
  });
});
