import type { BlockKind, ChatBlock } from "@reintersect/chat-structuring/contract";
import type { JSONContent } from "@tiptap/core";
import type { AgentRunDescription, ReferenceDescription } from "./types.ts";
import { describedText } from "@reintersect/chat-structuring/contract";
import {
  findAgentBlocks,
  getAuthoredNodes,
  getIntegrationBlocks,
  PollAttrsSchema,
} from "@reintersect/tiptap/isomorphic";
import { Array, HashMap, Option, pipe, Schema } from "effect";

const BLOCKS_MAX = 6;

const block = (
  kind: BlockKind,
  title: Option.Option<string>,
  summary: Option.Option<string>,
): ChatBlock => ({
  kind,
  ...Option.match(title, { onNone: () => ({}), onSome: (text) => ({ title: text }) }),
  ...Option.match(summary, { onNone: () => ({}), onSome: (text) => ({ summary: text }) }),
});

const appBlocks = (content: JSONContent, appTexts: HashMap.HashMap<string, string>) =>
  Array.map(getIntegrationBlocks(content), ({ blockId, title, summary }) =>
    block(
      "app",
      describedText(title),
      Option.orElse(Option.flatMap(HashMap.get(appTexts, blockId), describedText), () =>
        describedText(summary),
      ),
    ),
  );

const agentBlocks = (content: JSONContent, runs: HashMap.HashMap<string, AgentRunDescription>) =>
  Array.map(findAgentBlocks(content), ({ kind, id }) => {
    const run = Option.filter(HashMap.get(runs, id), () => kind !== "decision");

    return block(
      kind,
      Option.flatMap(run, ({ title }) => describedText(title)),
      Option.map(run, ({ state }) => state),
    );
  });

const pollBlocks = (content: JSONContent) =>
  Array.filterMap(getAuthoredNodes(content, "poll"), ({ attrs }) =>
    Option.map(Schema.decodeUnknownOption(PollAttrsSchema)(attrs), ({ question, options }) =>
      block(
        "poll",
        describedText(question),
        describedText(
          Array.join(
            Array.map(options, ({ label }) => label),
            "; ",
          ),
        ),
      ),
    ),
  );

const referenceBlocks = (references: ReadonlyArray<ReferenceDescription>) =>
  pipe(
    references,
    Array.map(({ title, summary }) =>
      block("reference", describedText(title), describedText(summary)),
    ),
    Array.filter(({ title, summary }) => title !== undefined || summary !== undefined),
  );

export interface MessageBlocksOptions {
  readonly content: JSONContent;
  readonly appTexts: HashMap.HashMap<string, string>;
  readonly runs: HashMap.HashMap<string, AgentRunDescription>;
  readonly references: ReadonlyArray<ReferenceDescription>;
}

export const messageBlocks = ({ content, appTexts, runs, references }: MessageBlocksOptions) =>
  Array.take(
    [
      ...appBlocks(content, appTexts),
      ...agentBlocks(content, runs),
      ...pollBlocks(content),
      ...referenceBlocks(references),
    ],
    BLOCKS_MAX,
  );
