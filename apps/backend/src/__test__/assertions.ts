// @ts-expect-error: vitest exists at runtime
import { expect } from "@effect/vitest";
import { Exit, ParseResult } from "effect";

export const expectParseError = (result: Exit.Exit<unknown, unknown>, message: string) => {
  expect(result).toStrictEqual(Exit.fail(expect.any(ParseResult.ParseError)));
  if (Exit.isFailure(result)) {
    expect(result.cause.toString()).toContain(message);
  }
};
