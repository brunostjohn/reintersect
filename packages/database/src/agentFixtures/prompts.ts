import type { JSONContent } from "@tiptap/core";
import {
  circleMention,
  mentionParagraph,
  personMention,
  postMention,
} from "@reintersect/database/loadtestContent";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";

export const promptDocument = (content: JSONContent[]) => ({ type: "doc", content });

export const promptParagraph = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

export const promptEmojiParagraph = (text: string) => ({
  type: "paragraph",
  content: [
    { type: "text", text: `${text} ` },
    { type: "emoji", attrs: { name: "rocket" } },
    { type: "text", text: " " },
    { type: "emoji", attrs: { name: "eyes" } },
  ],
});

export const promptPseudoCode = (lines: number, index: number) => ({
  type: "paragraph",
  content: Array.from({ length: lines }, (_unused, line) => [
    { type: "text", text: `const agentRow${index + line} = measureRow(${index + line});` },
    { type: "hardBreak" },
  ]).flat(),
});

export const promptList = (items: number, ordered: boolean) => ({
  type: ordered ? "orderedList" : "bulletList",
  content: Array.from({ length: items }, (_unused, item) => ({
    type: "listItem",
    content: [
      promptParagraph(`Step ${item + 1} — keep the wrapped height stable between renders.`),
    ],
  })),
});

export const promptMentionParagraph = () => ({
  type: "paragraph",
  content: [
    { type: "text", text: "Compare " },
    postMention(3),
    { type: "text", text: " with what " },
    personMention(BRUNO_MEMBER_ID, "Bruno St John"),
    { type: "text", text: " posted in " },
    circleMention(),
    { type: "text", text: " last week." },
  ],
});

const OPENINGS = [
  "Walk me through this and keep the explanation detailed.",
  "Summarise what changed and why it matters.",
  "Find every caller and tell me which ones are load bearing.",
  "Draft the release note, then critique your own draft.",
];

export const labelPrompt = (label: string) => promptDocument([promptParagraph(label)]);

export type PromptWeight = "oneLiner" | "wrapped" | "multiPara" | "pasted";

interface HeavyPromptOptions {
  index: number;
  weight: PromptWeight;
}

export const heavyPrompt = ({ index, weight }: HeavyPromptOptions) => {
  const opening = OPENINGS[index % OPENINGS.length];

  if (weight === "oneLiner") return promptDocument([promptParagraph(opening)]);

  if (weight === "wrapped") {
    return promptDocument([promptParagraph(`${opening} ${opening}`), mentionParagraph(index, 2)]);
  }

  if (weight === "multiPara") {
    return promptDocument([
      promptParagraph(opening),
      promptList(3, index % 2 === 0),
      mentionParagraph(index, 3),
    ]);
  }

  return promptDocument([
    promptParagraph(`${opening} Here is the block I pasted in:`),
    promptPseudoCode(18, index),
    promptList(5, false),
    promptMentionParagraph(),
  ]);
};

export const KITCHEN_SINK_PROMPTS = {
  short: () => promptDocument([promptParagraph(OPENINGS[0])]),
  lists: () => promptDocument([promptList(4, false), promptList(3, true)]),
  mentions: () => promptDocument([promptMentionParagraph(), mentionParagraph(1, 6)]),
  emoji: () => promptDocument([promptEmojiParagraph("Shipping the agents beta today")]),
  pseudoCode: () => promptDocument([promptParagraph("Paste:"), promptPseudoCode(24, 0)]),
  long: () =>
    promptDocument([
      promptParagraph(OPENINGS[1].repeat(12)),
      promptList(8, true),
      promptParagraph(OPENINGS[2].repeat(8)),
    ]),
} as const;
