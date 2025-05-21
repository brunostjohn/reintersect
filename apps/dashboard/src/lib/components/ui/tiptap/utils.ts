import type { Extensions } from "@tiptap/core";

export const appendIf = (condition: boolean, ...args: Extensions) => {
  if (condition) {
    return args;
  }
  return [];
};
