import type { ViewReaction } from "./types";
import { m } from "@reintersect/copy/messages";

const NAMED_REACTORS = 2;

export const reactionRemainder = ({ count, names }: ViewReaction) =>
  Math.max(0, count - names.length);

export const reactionNamesSummary = ({ count, names }: ViewReaction) => {
  const [first = m.text_reactions_unknown_reactor(), second = m.text_reactions_unknown_reactor()] =
    names;
  const remaining = count - NAMED_REACTORS;

  if (count <= 1) return first;
  if (remaining > 0) return m.text_reactions_summary_more({ first, second, count: remaining });

  return m.text_reactions_summary_pair({ first, second });
};
