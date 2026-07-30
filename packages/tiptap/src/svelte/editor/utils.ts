import type { Extensions } from "@tiptap/core";

export { invariant } from "#svelte/utils.ts";

export const appendIf = (condition: boolean, ...args: Extensions) => {
  if (condition) {
    return args;
  }

  return [];
};
