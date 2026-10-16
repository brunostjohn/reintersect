import type { BlockUiValidationOptions } from "./types.ts";
import { Effect } from "effect";
import { checkBlockUiDocument } from "./check.ts";

export const validateBlockUiDocument = Effect.fn("tiptap.validateBlockUiDocument")(function* (
  json: unknown,
  options: BlockUiValidationOptions = {},
) {
  return yield* checkBlockUiDocument(json, options);
});
