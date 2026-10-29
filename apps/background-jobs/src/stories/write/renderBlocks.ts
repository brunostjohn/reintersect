import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryPromptLabels } from "#stories/write/renderEvidence";
import type {
  StoryBlockSentence,
  StoryBlockView,
  StoryHistoryDated,
  StoryPass,
} from "#stories/write/types";
import { Array, DateTime, Option } from "effect";
import { gateLabel } from "#stories/write/renderEvidence";
import { alreadyTold } from "#stories/write/scope";
import { blockWordCount } from "#stories/write/simulate";
import { STORY_ALREADY_TOLD, STORY_MESSAGE_RUN_KIND } from "#stories/write/types";
import { isoMinute } from "#stories/write/validate/problem";

const EVERY_READER = "everyone who can open the story";

const DATE_FORMAT = { locale: "en-GB", day: "numeric", month: "short", year: "numeric" } as const;

const RUN_LINE = "  - people's own messages, quoted word for word";

const visibility = (labels: StoryPromptLabels, gate: StoryGate | null) =>
  gate === null ? EVERY_READER : `private to ${gateLabel(labels, gate)}`;

const editLabel = (editedAt: Option.Option<DateTime.Utc>) =>
  Option.match(editedAt, {
    onNone: () => "not edited by a person",
    onSome: (at) => `edited by a person at ${isoMinute(at)}`,
  });

const wordLabel = (count: number) => (count === 1 ? "1 word" : `${count} words`);

const dayLabel = (at: DateTime.Utc) => DateTime.formatUtc(at, DATE_FORMAT);

const datedLabel = ({ at, until }: StoryHistoryDated) =>
  Option.match(until, {
    onNone: () => `dated ${dayLabel(at)}`,
    onSome: (end) => `covers ${dayLabel(at)} to ${dayLabel(end)}`,
  });

const sentenceLine = ({ text, cites }: StoryBlockSentence) =>
  Array.isNonEmptyReadonlyArray(cites) ? `  - ${text} [${Array.join(cites, ",")}]` : `  - ${text}`;

interface BlockLinesOptions {
  readonly labels: StoryPromptLabels;
  readonly block: StoryBlockView;
  readonly told: boolean;
}

const blockLines = ({ labels, block, told }: BlockLinesOptions) => [
  Array.join(
    [
      block.blockId,
      block.kind,
      `region ${block.region}`,
      visibility(labels, block.gate),
      `owner ${block.owner}`,
      editLabel(block.lastHumanEditAt),
      wordLabel(blockWordCount(block)),
      ...Option.toArray(Option.map(Option.fromNullable(block.dated), datedLabel)),
      ...(told ? [STORY_ALREADY_TOLD] : []),
    ],
    " · ",
  ),
  ...(block.kind === STORY_MESSAGE_RUN_KIND ? [RUN_LINE] : []),
  ...Array.map(block.sentences, sentenceLine),
];

export const renderBlocks = (blocks: ReadonlyArray<StoryBlockView>, labels: StoryPromptLabels) =>
  Array.join(
    Array.flatMap(blocks, (block) => blockLines({ labels, block, told: false })),
    "\n",
  );

export interface RenderPassBlocksOptions {
  readonly blocks: ReadonlyArray<StoryBlockView>;
  readonly labels: StoryPromptLabels;
  readonly pass: StoryPass;
}

export const renderPassBlocks = ({ blocks, labels, pass }: RenderPassBlocksOptions) =>
  Array.join(
    Array.flatMap(blocks, (block) => blockLines({ labels, block, told: alreadyTold(pass, block) })),
    "\n",
  );
