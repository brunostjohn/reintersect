import type { StoryBlockOwner, StoryGate } from "@reintersect/effect/schema";
import type { StoryReadBlock, StoryReadResult } from "@reintersect/story-doc";
import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { RefGate } from "#stories/regate/types";
import type { StoryTextSentence } from "#stories/write/blockText";
import type {
  StoryBlockView,
  StoryEvidenceEntry,
  StoryHistoryDated,
  StoryTitleView,
} from "#stories/write/types";
import { ProvenanceSourceSchema } from "@reintersect/tiptap/isomorphic";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_NODE,
  StoryHistoryDatesAttrsSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, DateTime, HashMap, Match, Option, pipe, Schema } from "effect";
import { storyInlineText, storyNodeSentences } from "#stories/write/blockText";
import { STORY_GATED_SENTENCE_KIND, STORY_PARAGRAPH_KIND } from "#stories/write/types";

export const STORY_TITLE_BLOCK_ID = "title";

const ChartTextSchema = Schema.Struct({
  chart: Schema.Struct({ title: Schema.String }),
  sources: Schema.Array(ProvenanceSourceSchema),
});

interface DraftBlock extends Omit<StoryBlockView, "sentences"> {
  readonly sentences: ReadonlyArray<StoryTextSentence>;
}

export const provenanceKey = (source: ProvenanceSource) =>
  source.kind === "resource"
    ? `resource:${source.provider}:${source.ref}:${source.part.partId}`
    : `${source.kind}:${source.ref}`;

export const indexEvidence = (entries: ReadonlyArray<StoryEvidenceEntry>) =>
  new Map(
    Array.reverse(Array.map(entries, (entry) => [provenanceKey(entry.provenance), entry] as const)),
  );

const anchorKind = (source: ProvenanceSource) =>
  Match.value(source).pipe(
    Match.when({ kind: "resource", provider: "reintersect" }, () => "callSegment" as const),
    Match.when({ kind: "decision" }, () => "decision" as const),
    Match.when({ kind: "dm_message" }, () => "dmExcerpt" as const),
    Match.when({ kind: "agent_message" }, () => "agentAnswer" as const),
    Match.when({ kind: "coding_session" }, () => "codingSession" as const),
    Match.orElse(() => "message" as const),
  );

const ownerOf = (origin: StoryReadBlock["origin"]) =>
  Option.match(Option.fromNullable(origin), {
    onNone: (): StoryBlockOwner => "person",
    onSome: ({ owner, humanAuthored, lastAgentWriteId }): StoryBlockOwner =>
      humanAuthored || (owner === "writer" && lastAgentWriteId === null) ? "person" : owner,
  });

const nodeSentences = (node: StoryNodeJson) =>
  node.type === STORY_NODE.chart
    ? Option.match(Schema.decodeUnknownOption(ChartTextSchema)(node.attrs), {
        onNone: () => Array.empty<StoryTextSentence>(),
        onSome: ({ chart, sources }) => [{ text: chart.title, sources, gate: Option.none() }],
      })
    : storyNodeSentences(node);

const isoDay = (iso: string) => DateTime.make(`${iso}T00:00:00.000Z`);

const datedOf = (node: StoryNodeJson) =>
  pipe(
    Array.findFirst([node, ...(node.content ?? [])], ({ type }) => type === STORY_PARAGRAPH_KIND),
    Option.flatMap(({ attrs }) => Schema.decodeUnknownOption(StoryHistoryDatesAttrsSchema)(attrs)),
    Option.flatMap(({ at, until }) =>
      Option.map(
        isoDay(at),
        (start): StoryHistoryDated => ({
          at: start,
          until: Option.flatMap(Option.fromNullable(until), isoDay),
        }),
      ),
    ),
  );

const draftBlocks = (node: StoryNodeJson, entry: StoryReadBlock) => {
  const sentences = nodeSentences(node);
  const base = {
    blockId: entry.blockId,
    region: entry.region,
    gate: entry.gate,
    owner: ownerOf(entry.origin),
    lastHumanEditAt: Option.map(Option.fromNullable(entry.origin?.lastHumanEditAt), (editedAt) =>
      DateTime.unsafeMake(editedAt),
    ),
    kind: node.type,
    ...Option.match(entry.region === "history" ? datedOf(node) : Option.none<StoryHistoryDated>(), {
      onNone: () => ({}),
      onSome: (dated) => ({ dated }),
    }),
  };

  if (entry.region !== "now" || node.type !== STORY_PARAGRAPH_KIND) {
    return [{ ...base, sentences } satisfies DraftBlock];
  }

  const [ungated, gated] = Array.partition(sentences, ({ gate }) => Option.isSome(gate));

  return [
    { ...base, sentences: ungated } satisfies DraftBlock,
    ...Array.filterMap(gated, (sentence, index) =>
      Option.map(
        sentence.gate,
        (gate): DraftBlock => ({
          ...base,
          blockId: `${entry.blockId}#g${index + 1}`,
          gate,
          kind: STORY_GATED_SENTENCE_KIND,
          sentences: [sentence],
        }),
      ),
    ),
  ];
};

interface AnchorEntriesOptions {
  readonly drafts: ReadonlyArray<DraftBlock>;
  readonly evidenceIndex: ReadonlyMap<string, StoryEvidenceEntry>;
  readonly covered: (gate: StoryGate | null) => boolean;
  readonly audienceGate: StoryGate | null;
  readonly undatedAt: DateTime.Utc;
  readonly sourceGates?: ReadonlyMap<string, ReadonlyArray<RefGate>>;
}

const NO_SOURCE_GATES: ReadonlyMap<string, ReadonlyArray<RefGate>> = new Map();

const anchorEntries = ({
  drafts,
  evidenceIndex,
  covered,
  audienceGate,
  undatedAt,
  sourceGates = NO_SOURCE_GATES,
}: AnchorEntriesOptions) =>
  pipe(
    Array.flatMap(drafts, (draft) =>
      Array.flatMap(draft.sentences, (sentence) =>
        Array.map(sentence.sources, (source) => ({
          source,
          gate: source.gate ?? Option.getOrElse(sentence.gate, () => draft.gate ?? audienceGate),
        })),
      ),
    ),
    Array.dedupeWith((left, right) => provenanceKey(left.source) === provenanceKey(right.source)),
    Array.map(({ source, gate: stamped }) => {
      const current = Array.map(sourceGates.get(provenanceKey(source)) ?? [], ({ gate }) => gate);
      const anchor = Option.match(Option.fromNullable(evidenceIndex.get(provenanceKey(source))), {
        onNone: () => ({
          kind: anchorKind(source),
          provenance: source,
          gate: Option.getOrElse(Array.head(current), () => stamped),
          at: undatedAt,
          authorMemberId: null,
          sourceKey: provenanceKey(source),
          excerpt: source.quote ?? "",
          phase: null,
        }),
        onSome: (entry) => ({ ...entry, provenance: source }),
      });

      return { anchor, current };
    }),
    Array.filter(({ anchor, current }) => covered(anchor.gate) && Array.every(current, covered)),
    Array.map(({ anchor }, index): StoryEvidenceEntry => ({ ...anchor, key: `a${index + 1}` })),
  );

export const storyDocTitle = (doc: StoryNodeJson) =>
  Option.match(
    Array.findFirst(doc.content ?? [], (node) => node.type === STORY_NODE.title),
    {
      onNone: () => ({ emoji: null, title: "" }),
      onSome: (node) => ({
        emoji: Option.getOrNull(Schema.decodeUnknownOption(Schema.String)(node.attrs?.emoji)),
        title: storyInlineText(node),
      }),
    },
  );

export type ToBlockViewsOptions = Omit<AnchorEntriesOptions, "drafts"> & {
  readonly read: StoryReadResult;
};

const readDrafts = (read: StoryReadResult) => {
  const entries = HashMap.fromIterable(
    Array.map(read.blocks, (entry) => [entry.blockId, entry] as const),
  );

  return Array.flatMap(read.doc.content ?? [], (node) =>
    pipe(
      Schema.decodeUnknownOption(Schema.String)(node.attrs?.[STORY_BLOCK_ID_ATTR]),
      Option.filter(() => node.type !== STORY_NODE.region),
      Option.flatMap((blockId) => HashMap.get(entries, blockId)),
      Option.match({ onNone: () => [], onSome: (entry) => draftBlocks(node, entry) }),
    ),
  );
};

export const readBlockSources = (read: StoryReadResult) =>
  Array.map(readDrafts(read), ({ blockId, sentences }) => ({
    blockId,
    sources: Array.flatMap(sentences, ({ sources }) => sources),
  }));

export const toBlockViews = ({ read, ...options }: ToBlockViewsOptions) => {
  const drafts = readDrafts(read);
  const anchors = anchorEntries({ drafts, ...options });
  const anchorKeys = new Map(
    Array.map(anchors, ({ key, provenance }) => [provenanceKey(provenance), key] as const),
  );

  return {
    title: storyDocTitle(read.doc),
    anchors,
    blocks: Array.map(
      drafts,
      (draft): StoryBlockView => ({
        ...draft,
        sentences: Array.map(draft.sentences, ({ text, sources }) => ({
          text,
          cites: Array.dedupe(
            Array.filterMap(sources, (source) =>
              Option.fromNullable(anchorKeys.get(provenanceKey(source))),
            ),
          ),
        })),
      }),
    ),
  };
};

interface TitleBlockOptions {
  readonly title: StoryTitleView;
  readonly owner: StoryBlockOwner;
}

export const titleBlockView = ({ title, owner }: TitleBlockOptions): StoryBlockView => ({
  blockId: STORY_TITLE_BLOCK_ID,
  region: "title",
  gate: null,
  owner,
  lastHumanEditAt: title.lastHumanEditAt,
  kind: STORY_NODE.title,
  sentences: [{ text: title.title, cites: [] }],
});
