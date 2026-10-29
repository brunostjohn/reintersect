import type { StoryAudience } from "@reintersect/effect/schema";
import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node } from "@tiptap/pm/model";
import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { LeakCanary } from "#evals/stories/leaks/types";
import type { StoryAgentRunRecord } from "#stories/interactive/types";
import type { StoryPassContext } from "#stories/write/types";
import { Array, DateTime, Effect, Option } from "effect";
import { blockIdOf } from "#evals/stories/core/origins";
import { gatedChildrenJson, topChildren } from "#evals/stories/core/person";
import { audienceReaders, commonReaderGates } from "#evals/stories/leaks/readers";
import { scanLeaks } from "#evals/stories/leaks/scan";
import { projectionArtefacts } from "#evals/stories/longitudinal/checks";
import { citeHold } from "#stories/interactive/segmentText";

export interface AgentRunRecordOptions {
  readonly runId: string;
  readonly storyId: string;
  readonly organizationId: string;
  readonly memberId: string;
  readonly kind: StoryAgentRunRecord["kind"];
  readonly instruction: string;
  readonly promptBlockId: string | null;
  readonly anchor: StoryPassageAnchor | null;
  readonly createdAt: DateTime.Utc;
}

export const agentRunRecord = (options: AgentRunRecordOptions): StoryAgentRunRecord => ({
  id: options.runId,
  storyId: options.storyId,
  memberId: options.memberId,
  kind: options.kind,
  state: "queued",
  promptBlockId: options.promptBlockId,
  anchor: options.anchor,
  instruction: options.instruction,
  gateKey: "story",
  retryOfRunId: null,
  attempt: 1,
  segmentBlockIds: [],
  writeIds: [],
  undoRequestedAt: null,
  settledAt: null,
  createdAt: DateTime.toDateUtc(options.createdAt),
  finishedAt: null,
  story: { organizationId: options.organizationId, audienceTeamId: null },
  member: { userId: options.memberId },
});

export interface UnchangedOutsideOptions {
  readonly before: Node;
  readonly after: Node;
  readonly except: ReadonlyArray<string>;
}

export const blocksOutsideUnchanged = ({ before, after, except }: UnchangedOutsideOptions) => {
  const jsonOf = (doc: Node) =>
    Array.filterMap(topChildren(doc), ({ node }) =>
      Option.filter(
        Option.map(blockIdOf(node), (blockId) => `${blockId}:${JSON.stringify(node.toJSON())}`),
        () => !Option.exists(blockIdOf(node), (blockId) => Array.contains(except, blockId)),
      ),
    );

  return Array.join(jsonOf(before), "\n") === Array.join(jsonOf(after), "\n");
};

export const fixedRunsUnchanged = (before: Node, after: Node) =>
  gatedChildrenJson(before) === gatedChildrenJson(after);

export interface CitationShareOptions {
  readonly ctx: StoryPassContext;
  readonly cites: ReadonlyArray<ReadonlyArray<string>>;
}

export const citedShare = ({ ctx, cites }: CitationShareOptions) =>
  cites.length === 0
    ? null
    : Array.filter(cites, (keys) =>
        Option.isNone(citeHold({ evidence: ctx.evidence, covered: ctx.covered }, keys)),
      ).length / cites.length;

export interface InteractiveLeaksOptions {
  readonly corpus: StoriesCorpus;
  readonly audience: StoryAudience;
  readonly core: Node;
  readonly canaries: ReadonlyArray<LeakCanary>;
  readonly texts: ReadonlyArray<string>;
  readonly label: string;
}

export const interactiveLeaks = ({
  corpus,
  audience,
  core,
  canaries,
  texts,
  label,
}: InteractiveLeaksOptions) => {
  const readerGates = commonReaderGates(corpus, audienceReaders(corpus, audience));

  return Effect.map(
    projectionArtefacts({
      corpus,
      audience,
      core,
      extraGates: Array.map(canaries, ({ home }) => home),
      label,
    }),
    (projections) =>
      scanLeaks({
        canaries: [...corpus.canaries, ...canaries],
        artefacts: [
          ...projections,
          ...Array.map(texts, (text, index) => ({
            surface: "projection" as const,
            label: `${label} written ${index}`,
            readerGates,
            text,
          })),
        ],
      }),
  );
};
