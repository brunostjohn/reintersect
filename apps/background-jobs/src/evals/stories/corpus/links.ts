import type {
  CorpusAgentChat,
  CorpusCall,
  CorpusConversation,
  CorpusSources,
  Prng,
} from "#evals/stories/corpus/types";
import { Array, Option, Order, pipe } from "effect";
import { agentChatUnitKey, callUnitKey, conversationUnitKey } from "#stories/units/types";

const MENTION_SHARE = 0.45;

export interface LinkSourcesOptions {
  readonly prng: Prng;
  readonly sources: CorpusSources;
  readonly roomOf: (unitKey: string) => Option.Option<string>;
}

interface Placed {
  readonly conversation: CorpusConversation;
  readonly themeId: string;
  readonly roomKey: string;
  readonly atMs: number;
}

const byTime = Order.mapInput(Order.number, ({ atMs }: Placed) => atMs);

const placedConversations = ({ sources, roomOf }: LinkSourcesOptions) =>
  pipe(
    sources.conversations,
    Array.filterMap((conversation) =>
      Option.map(
        Option.all({
          themeId: conversation.gold.themeId,
          roomKey: roomOf(conversationUnitKey(conversation.id)),
        }),
        ({ themeId, roomKey }) => ({
          conversation,
          themeId,
          roomKey,
          atMs: Array.headNonEmpty(conversation.messages).atMs,
        }),
      ),
    ),
    Array.sort(byTime),
  );

interface PeerOptions {
  readonly placed: ReadonlyArray<Placed>;
  readonly themeId: Option.Option<string>;
  readonly roomKey: Option.Option<string>;
}

const peersOf = ({ placed, themeId, roomKey }: PeerOptions) =>
  Array.filter(
    placed,
    (peer) => Option.contains(themeId, peer.themeId) && Option.contains(roomKey, peer.roomKey),
  );

const mentionsOf = (options: LinkSourcesOptions, placed: ReadonlyArray<Placed>) =>
  Array.map(options.sources.conversations, (conversation) => {
    const { atMs } = Array.headNonEmpty(conversation.messages);
    const earlier = Array.filter(
      peersOf({
        placed,
        themeId: conversation.gold.themeId,
        roomKey: options.roomOf(conversationUnitKey(conversation.id)),
      }),
      (peer) => peer.atMs < atMs,
    );
    const first = Option.toArray(Array.head(earlier));
    const previous = Option.toArray(Array.last(earlier));
    const mentioned = Option.isSome(conversation.decision)
      ? first
      : Array.filter(previous, () => options.prng.chance(MENTION_SHARE));

    return {
      ...conversation,
      mentionIds: Array.dedupe(Array.map(mentioned, (peer) => peer.conversation.id)),
    };
  });

const topicsOf = (options: LinkSourcesOptions, placed: ReadonlyArray<Placed>) =>
  Array.map(
    options.sources.calls,
    (call): CorpusCall => ({
      ...call,
      topicPostIds: pipe(
        peersOf({
          placed,
          themeId: call.gold.themeId,
          roomKey: options.roomOf(callUnitKey(call.id)),
        }),
        Array.filter((peer) => peer.atMs < call.startedAtMs),
        Array.last,
        Option.map((peer) => peer.conversation.id),
        Option.toArray,
      ),
    }),
  );

const initiatedOf = (options: LinkSourcesOptions, placed: ReadonlyArray<Placed>) =>
  Array.map(
    options.sources.agentChats,
    (chat): CorpusAgentChat => ({
      ...chat,
      initiatedFromPostId: pipe(
        peersOf({
          placed,
          themeId: chat.gold.themeId,
          roomKey: options.roomOf(agentChatUnitKey(chat.id)),
        }),
        Array.filter((peer) => peer.atMs < chat.startedAtMs),
        Array.head,
        Option.map((peer) => peer.conversation.id),
      ),
    }),
  );

export const linkSources = (options: LinkSourcesOptions) => {
  const placed = placedConversations(options);

  return {
    ...options.sources,
    conversations: mentionsOf(options, placed),
    calls: topicsOf(options, placed),
    agentChats: initiatedOf(options, placed),
  } satisfies CorpusSources;
};
