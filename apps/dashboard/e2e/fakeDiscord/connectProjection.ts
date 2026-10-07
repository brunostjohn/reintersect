import type {
  DiscordEmulator,
  DiscordGatewayEmulator,
  EmulatedDiscordChannel,
  EmulatedDiscordMessage,
} from "@reintersect/effect/test/discordEmulator";
import type {
  FakeDiscordConnectInteractionResponse,
  FakeDiscordConnectMessage,
  FakeDiscordConnectThread,
  FakeDiscordGatewayStatus,
} from "./types";
import { Array, Effect, Option, Predicate } from "effect";

const threadParent = (channels: ReadonlyArray<EmulatedDiscordChannel>, channelId: string) =>
  Array.findFirst(channels, ({ id }) => id === channelId).pipe(
    Option.filter(({ thread }) => Option.isSome(thread)),
    Option.flatMap(({ parentId }) => parentId),
  );

const projectMessage = (
  channels: ReadonlyArray<EmulatedDiscordChannel>,
  message: EmulatedDiscordMessage,
): FakeDiscordConnectMessage => ({
  id: message.id,
  channelId: message.channelId,
  threadParentId: Option.getOrNull(threadParent(channels, message.channelId)),
  type: message.type,
  content: message.content,
  authorId: message.authorId,
  webhookUsername: Option.getOrNull(Option.map(message.webhook, ({ username }) => username)),
  pinned: message.pinned,
  edited: Option.isSome(message.editedTimestamp),
  allowedMentionUsers: Option.match(message.allowedMentions, {
    onNone: () => [],
    onSome: ({ users }) => users,
  }),
  reactions: Array.map(message.reactions, ({ emoji, userIds }) => ({
    emoji: emoji.name,
    userIds,
  })),
  components: message.components,
  embeds: message.embeds,
  referencedMessageId: Option.getOrNull(message.referencedMessageId),
});

export const channelMessages = (emulator: DiscordEmulator, channelId: string) =>
  Effect.map(emulator.snapshot, ({ channels, messages }) =>
    Array.filterMap(messages, (message) =>
      message.channelId === channelId ||
      Option.contains(threadParent(channels, message.channelId), channelId)
        ? Option.some(projectMessage(channels, message))
        : Option.none(),
    ),
  );

export const channelThreads = (emulator: DiscordEmulator, parentId: string) =>
  Effect.map(emulator.threads(parentId), (threads) =>
    Array.filterMap(threads, ({ id, name, thread }) =>
      Option.map(
        thread,
        ({ ownerId, appliedTags, archived }): FakeDiscordConnectThread => ({
          id,
          parentId,
          name,
          ownerId,
          appliedTags,
          archived,
        }),
      ),
    ),
  );

export const interactionResponses = (emulator: DiscordEmulator, token: string) =>
  Effect.map(emulator.interactionResponses, (responses) =>
    Array.filterMap(responses, (response) =>
      response.token === token
        ? Option.some<FakeDiscordConnectInteractionResponse>({
            kind: response.kind,
            interactionId: Option.getOrNull(response.interactionId),
            token: response.token,
            body: response.body,
          })
        : Option.none(),
    ),
  );

export const gatewayStatus = (gateway: DiscordGatewayEmulator) =>
  Effect.map(
    gateway.state,
    ({ connectionIds, sessions, sessionCount }): FakeDiscordGatewayStatus => ({
      connections: connectionIds.length,
      liveSessions: Array.filter(sessions, ({ connectionId }) => Option.isSome(connectionId))
        .length,
      identifies: sessionCount,
    }),
  );

const sameId = (data: unknown, id: string) =>
  Predicate.isRecord(data) &&
  (data.id === id || (Predicate.isRecord(data.user) && data.user.id === id));

export const lastDispatch = (gateway: DiscordGatewayEmulator, type: string, id: string) =>
  Effect.map(gateway.state, ({ sessions }) =>
    Array.findLast(
      Array.flatMap(sessions, ({ log }) => log),
      (frame) => frame.t === type && sameId(frame.d, id),
    ),
  );
