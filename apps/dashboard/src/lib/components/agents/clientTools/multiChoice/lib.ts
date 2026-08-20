import type { ClientToolProps } from "$lib/components/agents/parts/types";

export type MultiChoiceInput = ClientToolProps<"multiChoice">["input"];

export type MultiChoiceQuestion = MultiChoiceInput["questions"][number];

export type MultiChoiceReply = MultiChoiceQuestion["replies"][number];

export type MultiChoiceAnswer =
  | { selected: "reply"; reply: string }
  | { selected: "userTyped"; answer: string }
  | { selected: "skipped" };

export const EASE = "transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]";

export const ANSWER_ECHO_MS = 220;
