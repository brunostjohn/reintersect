import type { StoredStoryBlock, StoredStoryPayload } from "@reintersect/background-jobs";
import type { PublicChatTurn, PublicStoryMessage } from "@reintersect/effect/types";
import type { JSONContent } from "@tiptap/core";
import { PUBLIC_STORY_QUOTE_NODE } from "@reintersect/effect/types";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashSet, Match, Option, pipe, Record, Schema } from "effect";
import { markdownFileIds } from "#publicLinks/snapshot/chatMedia";
import {
  fileIdOf,
  fileKey,
  STORY_CITE_MARK,
  StoryChartKeysSchema,
  StoryCiteAttrsSchema,
  StoryQuoteKeysSchema,
  storyKey,
} from "#publicLinks/snapshot/storyKeys";
import { pruneStoryNode, publicStoryNode, storyDocOf } from "#publicLinks/snapshot/storyPrune";
import { keptTurnResources } from "#publicLinks/turnResources";

const MEDIA_NODE_TYPES: ReadonlySet<string> = new Set(["image", "file", "video"]);

const MediaIdSchema = Schema.Struct({ id: Schema.NonEmptyString });

const EMPTY_DOC: JSONContent = { type: "doc", content: [] };

const docNodes = (node: JSONContent): ReadonlyArray<JSONContent> => [
  node,
  ...Array.flatMap(node.content ?? [], docNodes),
];

const decodedKeys = <A extends { readonly keys: ReadonlyArray<string> }>(
  schema: Schema.Schema<A>,
  attrs: unknown,
) =>
  Option.match(Schema.decodeUnknownOption(schema)(attrs), {
    onNone: () => Array.empty<string>(),
    onSome: ({ keys }) => keys,
  });

const nodeKeys = (node: JSONContent) => [
  ...(node.type === PUBLIC_STORY_QUOTE_NODE ? decodedKeys(StoryQuoteKeysSchema, node.attrs) : []),
  ...(node.type === STORY_NODE.chart ? decodedKeys(StoryChartKeysSchema, node.attrs) : []),
  ...Array.flatMap(node.marks ?? [], ({ type, attrs }) =>
    type === STORY_CITE_MARK ? decodedKeys(StoryCiteAttrsSchema, attrs) : [],
  ),
  ...(MEDIA_NODE_TYPES.has(node.type ?? "")
    ? Option.match(Schema.decodeUnknownOption(MediaIdSchema)(node.attrs), {
        onNone: () => [],
        onSome: ({ id }) => [fileKey(id)],
      })
    : []),
];

const documentKeys = (document: unknown) =>
  Option.match(storyDocOf(document), {
    onNone: () => Array.empty<string>(),
    onSome: (doc) => Array.flatMap(docNodes(doc), nodeKeys),
  });

const turnKeys = (turn: PublicChatTurn) =>
  Match.value(turn).pipe(
    Match.tagsExhaustive({
      user: ({ id, fileIds }) => [
        storyKey({ kind: "agentMessage", id }),
        ...Array.map(fileIds, fileKey),
      ],
      assistant: ({ id, parts }) => [
        storyKey({ kind: "agentMessage", id }),
        ...Array.flatMap(parts, (part) =>
          part._tag === "text" ? Array.map(markdownFileIds(part.markdown), fileKey) : [],
        ),
      ],
    }),
  );

const messageKeys = ({ id, fileIds, content }: PublicStoryMessage) => [
  storyKey({ kind: "chatMessage", id }),
  ...Array.map(fileIds, fileKey),
  ...documentKeys(content),
];

export const documentFileIds = (document: unknown) =>
  Array.filterMap(documentKeys(document), fileIdOf);

export const messageFileIds = (message: PublicStoryMessage) =>
  Array.filterMap(messageKeys(message), fileIdOf);

export const turnFileIds = (turn: PublicChatTurn) => Array.filterMap(turnKeys(turn), fileIdOf);

const blockKeys = (block: StoredStoryBlock) =>
  Match.value(block).pipe(
    Match.withReturnType<ReadonlyArray<string>>(),
    Match.tagsExhaustive({
      prose: ({ content }) => documentKeys(content),
      messageRun: ({ messages }) => Array.flatMap(messages, messageKeys),
      agentRun: ({ turns }) => Array.flatMap(turns, turnKeys),
      conversations: ({ items }) =>
        Array.map(items, ({ id }) => storyKey({ kind: "conversation", id })),
      decisions: ({ items }) => Array.map(items, ({ id }) => storyKey({ kind: "decision", id })),
    }),
  );

export const storyEvidenceKeys = (payload: StoredStoryPayload) =>
  Array.dedupe([
    ...Array.map(payload.mastheadCites, storyKey),
    ...Array.flatMap(payload.blocks, blockKeys),
  ]);

export interface StoryLiveness {
  readonly liveKeys: HashSet.HashSet<string>;
  readonly activePeople: HashSet.HashSet<string>;
}

const prunedDocument = (document: unknown, live: HashSet.HashSet<string>) =>
  Option.flatMap(storyDocOf(document), (doc) => pruneStoryNode(doc, live));

const nonEmpty = <A>(items: ReadonlyArray<A>) =>
  Option.liftPredicate(items, Array.isNonEmptyReadonlyArray);

const liveFiles = (fileIds: ReadonlyArray<string>, live: HashSet.HashSet<string>) =>
  Array.filter(fileIds, (id) => HashSet.has(live, fileKey(id)));

const prunedMessage = (message: PublicStoryMessage, live: HashSet.HashSet<string>) =>
  pipe(
    Option.liftPredicate(message, ({ id }) =>
      HashSet.has(live, storyKey({ kind: "chatMessage", id })),
    ),
    Option.map((kept) => ({
      ...kept,
      content: Option.getOrElse(prunedDocument(kept.content, live), () => EMPTY_DOC),
      fileIds: liveFiles(kept.fileIds, live),
    })),
  );

const prunedTurn = (turn: PublicChatTurn, live: HashSet.HashSet<string>) =>
  pipe(
    Option.liftPredicate(turn, ({ id }) =>
      HashSet.has(live, storyKey({ kind: "agentMessage", id })),
    ),
    Option.map(
      (kept): PublicChatTurn =>
        kept._tag === "user" ? { ...kept, fileIds: liveFiles(kept.fileIds, live) } : kept,
    ),
  );

const keyedLive =
  (live: HashSet.HashSet<string>, kind: "conversation" | "decision") =>
  ({ id }: { readonly id: string }) =>
    HashSet.has(live, storyKey({ kind, id }));

const prunedBlock = (block: StoredStoryBlock, live: HashSet.HashSet<string>) =>
  Match.value(block).pipe(
    Match.withReturnType<Option.Option<StoredStoryBlock>>(),
    Match.tagsExhaustive({
      prose: (prose) =>
        Option.map(prunedDocument(prose.content, live), (content) => ({ ...prose, content })),
      messageRun: (run) =>
        Option.map(
          nonEmpty(Array.filterMap(run.messages, (message) => prunedMessage(message, live))),
          (messages) => ({ ...run, messages }),
        ),
      agentRun: (run) =>
        Option.map(
          nonEmpty(Array.filterMap(run.turns, (turn) => prunedTurn(turn, live))),
          (turns) => ({ ...run, turns }),
        ),
      conversations: (list) =>
        Option.map(
          nonEmpty(Array.filter(list.items, keyedLive(live, "conversation"))),
          (items) => ({
            ...list,
            items,
          }),
        ),
      decisions: (list) =>
        Option.map(nonEmpty(Array.filter(list.items, keyedLive(live, "decision"))), (items) => ({
          ...list,
          items,
        })),
    }),
  );

export const pruneStoredStory = (
  payload: StoredStoryPayload,
  { liveKeys, activePeople }: StoryLiveness,
) => {
  const blocks = Array.filterMap(payload.blocks, (block) => prunedBlock(block, liveKeys));
  const shownFiles = HashSet.fromIterable(
    Array.filterMap(Array.flatMap(blocks, blockKeys), fileIdOf),
  );
  const shown = <V>(record: Record.ReadonlyRecord<string, V>) =>
    Record.filter(record, (_, fileId) => HashSet.has(shownFiles, fileId));

  return {
    ...payload,
    masthead: {
      ...payload.masthead,
      whereStands: Array.every(payload.mastheadCites, (ref) => HashSet.has(liveKeys, storyKey(ref)))
        ? payload.masthead.whereStands
        : null,
      people: Array.filter(payload.masthead.people, ({ id }) => HashSet.has(activePeople, id)),
    },
    blocks,
    resources: keptTurnResources(
      Array.flatMap(blocks, (block) => (block._tag === "agentRun" ? block.turns : [])),
      {
        ...payload.resources,
        files: shown(payload.resources.files),
        videos: shown(payload.resources.videos),
      },
    ),
  } satisfies StoredStoryPayload;
};

const publicDocument = (document: unknown) =>
  Option.match(storyDocOf(document), { onNone: () => EMPTY_DOC, onSome: publicStoryNode });

const publicBlock = (block: StoredStoryBlock) =>
  Match.value(block).pipe(
    Match.withReturnType<StoredStoryBlock>(),
    Match.tag("prose", (prose) => ({ ...prose, content: publicDocument(prose.content) })),
    Match.tag("messageRun", (run) => ({
      ...run,
      messages: Array.map(run.messages, (message) => ({
        ...message,
        content: publicDocument(message.content),
      })),
    })),
    Match.orElse((other) => other),
  );

export const publicStory = ({ masthead, blocks, resources }: StoredStoryPayload) => ({
  masthead,
  blocks: Array.map(blocks, publicBlock),
  resources,
});
