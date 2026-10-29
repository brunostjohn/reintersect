import type { TranslatorConfigFactory } from "node-html-markdown";
import { Option, pipe, String } from "effect";
import { closeTag, openTag } from "#server/agentRender/tags.ts";

const STORY_TOKEN_TAG = "story-token";

const STORY_TOKEN_ATTRIBUTE = "data-story-token";

const STORY_GATE_ATTRIBUTE = "data-story-gate";

const PRIVATE_TAG = "Private";

export const storyToken = (token: string) =>
  [STORY_TOKEN_TAG, { [STORY_TOKEN_ATTRIBUTE]: token }] as const;

export const storyGateTranslator: TranslatorConfigFactory = ({ node }) =>
  Option.match(Option.fromNullable(node.getAttribute(STORY_GATE_ATTRIBUTE)), {
    onNone: () => ({}),
    onSome: (gate) => ({ prefix: openTag(PRIVATE_TAG, { gate }), postfix: closeTag(PRIVATE_TAG) }),
  });

const storyTokenTranslator: TranslatorConfigFactory = ({ node }) =>
  pipe(
    Option.fromNullable(node.getAttribute(STORY_TOKEN_ATTRIBUTE)),
    Option.filter(String.isNonEmpty),
    Option.match({
      onNone: () => ({ ignore: true }),
      onSome: (token) => ({ content: token, recurse: false, surroundingNewlines: 2 }),
    }),
  );

export const storyTranslators = {
  aside: storyGateTranslator,
  [STORY_TOKEN_TAG]: storyTokenTranslator,
};
