import type { StoryGate } from "@reintersect/effect/schema";
import type { MessageRunSource, StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryEvidenceEntry, StoryPassContext } from "#stories/write/types";
import {
  MessageRunAttrsSchema,
  STORY_NODE,
  StoryNodeJsonSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, DateTime, HashSet, Match, Option, Order, pipe, Schema } from "effect";

export interface QuotableMessage {
  readonly entry: StoryEvidenceEntry;
  readonly source: MessageRunSource;
}

export interface MessageRunPlan {
  readonly node: StoryNodeJson;
  readonly gate: StoryGate | null;
}

const BY_TIME = Order.mapInput(DateTime.Order, ({ entry }: QuotableMessage) => entry.at);

export const runSourceKey = (source: MessageRunSource) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: ({ teamId }) => `circle:${teamId}`,
      dm: ({ memberIds }) => `dm:${Array.join(Array.sort(memberIds, Order.string), ",")}`,
      agentChat: ({ conversationId }) => `agentChat:${conversationId}`,
    }),
  );

export const quotableMessage = (ctx: StoryPassContext, key: string) =>
  Option.flatMap(Option.fromNullable(ctx.evidence.get(key)), (entry) =>
    Option.map(Option.fromNullable(entry.run), (source): QuotableMessage => ({ entry, source })),
  );

const nodesOf = (node: StoryNodeJson): ReadonlyArray<StoryNodeJson> => [
  node,
  ...Array.flatMap(node.content ?? [], nodesOf),
];

const runsIn = (doc: StoryNodeJson) =>
  Array.filterMap(nodesOf(doc), (node) =>
    node.type === STORY_NODE.messageRun
      ? Schema.decodeUnknownOption(MessageRunAttrsSchema)(node.attrs)
      : Option.none(),
  );

export const storyRunCount = (doc: StoryNodeJson) =>
  Array.filter(nodesOf(doc), ({ type }) => type === STORY_NODE.messageRun).length;

export const quotedMessageIds = (doc: StoryNodeJson) =>
  HashSet.fromIterable(Array.flatMap(runsIn(doc), ({ messageIds }) => messageIds));

const oneSource = (messages: Array.NonEmptyReadonlyArray<QuotableMessage>) => {
  const [first] = messages;

  return Option.liftPredicate(first, () =>
    Array.every(
      messages,
      ({ entry, source }) =>
        runSourceKey(source) === runSourceKey(first.source) && entry.gate === first.entry.gate,
    ),
  );
};

export const messageRunPlan = (ctx: StoryPassContext, keys: ReadonlyArray<string>) =>
  pipe(
    Option.all(Array.map(Array.dedupe(keys), (key) => quotableMessage(ctx, key))),
    Option.flatMap((messages) => Option.liftPredicate(messages, Array.isNonEmptyArray)),
    Option.flatMap((messages) =>
      Option.map(oneSource(messages), ({ source, entry }) => ({
        gate: entry.gate,
        attrs: {
          blockId: null,
          source,
          messageIds: Array.map(
            Array.sort(messages, BY_TIME),
            ({ entry: each }) => each.provenance.ref,
          ),
        },
      })),
    ),
    Option.filter(({ attrs }) => Schema.is(MessageRunAttrsSchema)(attrs)),
    Option.flatMap(({ gate, attrs }) =>
      Option.map(
        Schema.decodeUnknownOption(Schema.parseJson(StoryNodeJsonSchema))(
          JSON.stringify({ type: STORY_NODE.messageRun, attrs }),
        ),
        (node): MessageRunPlan => ({ node, gate }),
      ),
    ),
  );
