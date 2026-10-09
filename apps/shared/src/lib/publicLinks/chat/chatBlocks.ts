import type { PublicChatPartSchema } from "@reintersect/effect/types/publicLink";
import { Array, Number } from "effect";

const INLINE_STEP_LIMIT = 3;

type ChatPart = typeof PublicChatPartSchema.Encoded;

export type ChatStep = Extract<ChatPart, { readonly _tag: "step" }>;

export interface ChatStepRun {
  readonly _tag: "steps";
  readonly steps: Array.NonEmptyReadonlyArray<ChatStep>;
  readonly total: number;
  readonly collapsed: boolean;
}

export type ChatBlock = Exclude<ChatPart, ChatStep> | ChatStepRun;

const isStep = (part: ChatPart): part is ChatStep => part._tag === "step";

const stepRun = (steps: Array.NonEmptyReadonlyArray<ChatStep>) =>
  ({
    _tag: "steps",
    steps,
    total: Number.sumAll(Array.map(steps, ({ count }) => count)),
    collapsed: steps.length > INLINE_STEP_LIMIT,
  }) satisfies ChatStepRun;

const groupBlocks = (group: Array.NonEmptyReadonlyArray<ChatPart>): ReadonlyArray<ChatBlock> => {
  const [texts, steps] = Array.partition(group, isStep);

  return Array.isNonEmptyReadonlyArray(steps) ? [stepRun(steps)] : texts;
};

export const chatBlocks = (parts: ReadonlyArray<ChatPart>) =>
  Array.match(parts, {
    onEmpty: () => Array.empty<ChatBlock>(),
    onNonEmpty: (nonEmpty) =>
      Array.flatMap(
        Array.groupWith(nonEmpty, (self, that) => isStep(self) && isStep(that)),
        groupBlocks,
      ),
  });
