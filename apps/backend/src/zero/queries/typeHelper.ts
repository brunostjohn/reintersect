import { inferDefinition, type } from "arktype";
import { validateDefinition } from "arktype";

export const zeroType =
  <const def, args, $ = object>(schema: validateDefinition<def, $, args>) =>
  (thing: unknown[]): inferDefinition<def, $, args> => {
    const output = type(schema)(thing);

    if (output instanceof type.errors) {
      throw new Error("Invalid input", { cause: output });
    }

    return output;
  };
