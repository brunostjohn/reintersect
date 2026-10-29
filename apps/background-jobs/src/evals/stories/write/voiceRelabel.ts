import type { CorpusCall, CorpusCallVoice, StoriesCorpus } from "#evals/stories/corpus/types";
import type { MeetingTarget, RelabelCheckOptions } from "#evals/stories/write/types";
import type { SpeakersRelabeledCause } from "#stories/voice/types";
import type { StoryBlockSentence, StoryBlockView } from "#stories/write/types";
import { Array, Duration, Option } from "effect";
import { writerFixtures } from "#evals/stories/write/fixtures";
import { PRIOR_NOW_BLOCK_ID } from "#evals/stories/write/prior";
import { meetingCredit, rewriteNow } from "#evals/stories/write/voiceCredits";
import { relabeledKeys, speakersRelabeledLines } from "#stories/voice/relabelPrompt";
import { storyWriterPrompt } from "#stories/write/prompt";
import { renderBlocks } from "#stories/write/renderBlocks";
import { replacedByRewriteNow, simulateOps } from "#stories/write/simulate";
import { STORY_PARAGRAPH_KIND } from "#stories/write/types";
import { validateUpdate } from "#stories/write/validate/index";

const LABELED_AFTER_MS = Duration.toMillis(Duration.hours(1));

const confirmGuess = (call: CorpusCall, target: MeetingTarget) => ({
  ...call,
  voices: Array.map(
    call.voices,
    (voice): CorpusCallVoice =>
      voice.id === target.voice.id
        ? {
            ...voice,
            resolution: "confirmed",
            labeledAtMs: Option.some(call.endedAtMs + LABELED_AFTER_MS),
          }
        : voice,
  ),
});

export const relabeledCorpus = (corpus: StoriesCorpus, target: MeetingTarget) => ({
  ...corpus,
  calls: Array.map(corpus.calls, (call) =>
    call.id === target.call.id ? confirmGuess(call, target) : call,
  ),
});

const hedgedNow = (sentence: StoryBlockSentence): StoryBlockView => ({
  blockId: PRIOR_NOW_BLOCK_ID,
  region: "now",
  gate: null,
  owner: "writer",
  lastHumanEditAt: Option.none(),
  kind: STORY_PARAGRAPH_KIND,
  sentences: [sentence],
});

const withHedgedNow = (blocks: ReadonlyArray<StoryBlockView>, sentence: StoryBlockSentence) => {
  const kept = Array.filter(blocks, (block) => !replacedByRewriteNow(block));

  return [
    ...Array.filter(kept, ({ region }) => region === "title"),
    hedgedNow(sentence),
    ...Array.filter(kept, ({ region }) => region !== "title"),
  ];
};

interface KeptProbablyOptions {
  readonly blocks: ReadonlyArray<StoryBlockView>;
  readonly keys: ReadonlyArray<string>;
  readonly name: string;
}

const keptProbably = ({ blocks, keys, name }: KeptProbablyOptions) => {
  const firstName = Option.getOrElse(Array.head(name.split(" ")), () => name);

  return Array.filter(
    Array.flatMap(blocks, ({ sentences }) => sentences),
    ({ text, cites }) =>
      Array.some(cites, (key) => Array.contains(keys, key)) &&
      text.toLowerCase().includes("probably") &&
      text.includes(firstName),
  ).length;
};

const listed = (keys: ReadonlyArray<string>) =>
  Array.isNonEmptyReadonlyArray(keys) ? Array.join(keys, ", ") : "none";

export const relabelCheck = ({ corpus, found }: RelabelCheckOptions) => {
  const id = `${found.fixture.id}:relabel`;
  const { name } = found.voice.speaker;
  const cause = {
    _tag: "speakersRelabeled",
    sourceRef: { kind: "call", id: found.call.id },
    changes: [{ before: { name, probable: true }, after: { name, probable: false } }],
  } satisfies SpeakersRelabeledCause;
  const relabeled = Array.findFirst(
    writerFixtures(relabeledCorpus(corpus, found)),
    (fixture) => fixture.id === found.fixture.id,
  );

  return Option.match(relabeled, {
    onNone: () => ({
      id,
      passed: false,
      detail: "the relabeled corpus builds no matching fixture",
    }),
    onSome: ({ built }) => {
      const blocks = withHedgedNow(built.ctx.blocks, {
        text: meetingCredit(name, true),
        cites: [found.entry.key],
      });
      const ctx = { ...built.ctx, blocks };
      const lines = speakersRelabeledLines(cause, ctx);
      const prompt = storyWriterPrompt({
        ...built,
        ctx,
        renderedBlocks: renderBlocks(blocks, built.labels),
        tools: false,
        refreshCause: cause,
      });
      const keys = relabeledKeys(cause, ctx);
      const revision = validateUpdate(ctx, rewriteNow(meetingCredit(name, false), found.entry.key));
      const revised = simulateOps({
        blocks,
        ops: Array.map(revision.ops, (op, index) => ({ index, op })),
        pass: ctx.pass,
      });
      const before = keptProbably({ blocks, keys, name });
      const after = keptProbably({ blocks: revised, keys, name });
      const rendered =
        Array.isNonEmptyReadonlyArray(lines) && prompt.user.includes(Array.join(lines, "\n"));

      return {
        id,
        passed:
          rendered &&
          Array.contains(keys, found.entry.key) &&
          before > 0 &&
          revision.ops.length === 1 &&
          after === 0,
        detail: `cause rendered ${rendered}, relabeled keys ${listed(keys)}, probably credits ${before} before and ${after} after the revision`,
      };
    },
  });
};
