import type { ReintersectResult } from "@reintersect/sdk";
import { expect } from "@playwright/test";

interface TaggedError {
  readonly _tag: string;
}

export const resultData = <A extends {}, E extends TaggedError>(
  result: ReintersectResult<A, E>,
) => {
  expect(result.error).toBeNull();
  if (result.data === null) throw result.error;
  return result.data;
};

export const expectResultError = <A, E extends TaggedError>(
  result: ReintersectResult<A, E>,
  tag: string,
) => {
  expect(result.data).toBeNull();
  expect(result.error?._tag).toBe(tag);
};
