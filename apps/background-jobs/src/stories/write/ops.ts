import type { StoryOp, StoryParagraph, StorySentence } from "#stories/write/contract";
import { Array, Match, Option } from "effect";

export const paragraphSentences = (paragraphs: ReadonlyArray<StoryParagraph>) =>
  Array.flatMap(paragraphs, ({ sentences }) => sentences);

export const storyOpSentences = (op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminatorsExhaustive("kind")({
      RewriteNow: ({ paragraphs }) => paragraphSentences(paragraphs),
      AddGatedNowSentence: ({ sentence }) => [sentence],
      AddHistory: ({ sentences }) => sentences,
      FoldHistory: ({ sentences }) => sentences,
      ReviseBlock: ({ paragraphs }) => paragraphSentences(paragraphs),
      InsertSection: ({ paragraphs }) => paragraphSentences(paragraphs),
      DeleteBlock: () => Array.empty<StorySentence>(),
      SetStatus: ({ whereStands }) => Option.toArray(Option.fromNullable(whereStands)),
      Retitle: () => Array.empty<StorySentence>(),
      InsertChart: ({ title }) => [title],
      InsertMessageRun: ({ narration }) => [narration],
    }),
  );

export const storyOpContradicting = (op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminators("kind")({
      FoldHistory: ({ contradictingEvidence }) => contradictingEvidence,
      ReviseBlock: ({ contradictingEvidence }) => contradictingEvidence,
      DeleteBlock: ({ contradictingEvidence }) => contradictingEvidence,
      SetStatus: ({ contradictingEvidence }) => contradictingEvidence,
      Retitle: ({ contradictingEvidence }) => contradictingEvidence,
    }),
    Match.orElse(() => Array.empty<string>()),
  );

export const storyChartCites = (op: StoryOp) =>
  op.kind === "InsertChart" && op.data.source === "evidence" ? op.data.cite : Array.empty<string>();

export const storyRunCites = (op: StoryOp) =>
  op.kind === "InsertMessageRun" ? op.messages : Array.empty<string>();

export const storyStatusCites = (op: StoryOp) =>
  op.kind === "SetStatus" ? op.evidence : Array.empty<string>();

export const storyOpCites = (op: StoryOp) =>
  Array.dedupe([
    ...Array.flatMap(storyOpSentences(op), ({ cite }) => cite),
    ...storyOpContradicting(op),
    ...storyChartCites(op),
    ...storyRunCites(op),
    ...storyStatusCites(op),
  ]);
