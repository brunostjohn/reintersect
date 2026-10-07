import type {
  DiscordEmulatorRoute,
  DiscordEmulatorRouteHandler,
  EmulatedDiscordMessage,
  EmulatedDiscordRequest,
} from "#testFixtures/discordEmulator/types";
import { MessageType, PermissionFlagsBits } from "discord-api-types/v10";
import { Array, Either, Option, pipe } from "effect";
import { hasPermissions } from "#services/discord/connect/permissions";
import { botInChannel } from "#testFixtures/discordEmulator/access";
import { decodeBody, MessageBody, MessageEditBody } from "#testFixtures/discordEmulator/bodies";
import { deleteMessage, reviseMessage, sendMessage } from "#testFixtures/discordEmulator/messages";
import {
  DISCORD_EMULATOR_FAILURES,
  ensure,
  invalidFormBody,
  NO_CONTENT,
  ok,
} from "#testFixtures/discordEmulator/replies";
import { isAfter, sortedBySnowflake } from "#testFixtures/discordEmulator/snowflake";
import { findMessage, isThread, transition } from "#testFixtures/discordEmulator/state";
import {
  editable,
  sendable,
  validContent,
  validFlags,
  validMessage,
} from "#testFixtures/discordEmulator/validation";
import { wireMessage } from "#testFixtures/discordEmulator/wire";

const DEFAULT_PAGE_LIMIT = 50;

const MAX_PAGE_LIMIT = 100;

interface PageOptions {
  readonly messages: ReadonlyArray<EmulatedDiscordMessage>;
  readonly query: EmulatedDiscordRequest["query"];
  readonly limit: number;
}

const pageOf = ({ messages, query, limit }: PageOptions) => {
  const half = Math.floor(limit / 2);

  return pipe(
    Option.firstSomeOf([
      Option.map(Option.fromNullable(query.after), (after) =>
        Array.take(
          Array.filter(messages, ({ id }) => isAfter(id, after)),
          limit,
        ),
      ),
      Option.map(Option.fromNullable(query.before), (before) =>
        Array.takeRight(
          Array.filter(messages, ({ id }) => isAfter(before, id)),
          limit,
        ),
      ),
      Option.map(Option.fromNullable(query.around), (around) => [
        ...Array.takeRight(
          Array.filter(messages, ({ id }) => isAfter(around, id)),
          half,
        ),
        ...Array.filter(messages, ({ id }) => id === around),
        ...Array.take(
          Array.filter(messages, ({ id }) => isAfter(id, around)),
          half,
        ),
      ]),
    ]),
    Option.getOrElse(() => Array.takeRight(messages, limit)),
    Array.reverse,
  );
};

const listMessages: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request } = context;
    const { app, channel, granted } = yield* botInChannel(context, PermissionFlagsBits.ViewChannel);

    const limit = Number(request.query.limit ?? DEFAULT_PAGE_LIMIT);
    const cursors = Array.filter(
      [request.query.after, request.query.before, request.query.around],
      (cursor) => cursor !== undefined,
    );

    yield* ensure(
      Number.isInteger(limit) && limit >= 1 && limit <= MAX_PAGE_LIMIT,
      invalidFormBody("limit", "Value must be between 1 and 100."),
    );
    yield* ensure(
      cursors.length <= 1,
      invalidFormBody("before", "Only one of before, after and around may be passed."),
    );

    const readable = hasPermissions(granted, PermissionFlagsBits.ReadMessageHistory)
      ? sortedBySnowflake(Array.filter(state.messages, ({ channelId }) => channelId === channel.id))
      : [];

    return transition(
      state,
      ok(
        Array.map(pageOf({ messages: readable, query: request.query, limit }), (message) =>
          wireMessage({ state, message, viewerId: app.clientId }),
        ),
      ),
    );
  });

const getMessage: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, params } = context;
    const { app, channel } = yield* botInChannel(context, PermissionFlagsBits.ReadMessageHistory);
    const message = yield* findMessage(state, {
      channelId: channel.id,
      messageId: params.messageId,
    });

    return transition(state, ok(wireMessage({ state, message, viewerId: app.clientId })));
  });

const createMessage: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request } = context;
    const { app, channel, granted } = yield* botInChannel(context, PermissionFlagsBits.ViewChannel);
    const body = yield* decodeBody(MessageBody, request.body);

    yield* ensure(
      hasPermissions(
        granted,
        isThread(channel)
          ? PermissionFlagsBits.SendMessagesInThreads
          : PermissionFlagsBits.SendMessages,
      ),
      DISCORD_EMULATOR_FAILURES.missingPermissions,
    );
    yield* sendable(channel, granted);
    yield* validMessage({ ...body, uploads: request.uploads });
    yield* validFlags(body.flags);

    const referencedMessageId = yield* Option.match(body.messageReference, {
      onNone: () => Either.right(Option.none<string>()),
      onSome: ({ messageId }) =>
        Either.mapBoth(findMessage(state, { channelId: channel.id, messageId }), {
          onLeft: () => invalidFormBody("message_reference", "Unknown message"),
          onRight: ({ id }) => Option.some(id),
        }),
    });
    const sent = sendMessage(state, {
      channel,
      authorId: app.clientId,
      content: body.content,
      type: Option.isSome(referencedMessageId) ? MessageType.Reply : MessageType.Default,
      embeds: body.embeds,
      components: body.components,
      uploads: request.uploads,
      allowedMentions: body.allowedMentions,
      flags: body.flags,
      referencedMessageId,
    });

    return {
      ...sent,
      value: ok(wireMessage({ state: sent.state, message: sent.value, viewerId: app.clientId })),
    };
  });

const editMessage: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request, params } = context;
    const { app, channel } = yield* botInChannel(context, PermissionFlagsBits.ViewChannel);
    const message = yield* findMessage(state, {
      channelId: channel.id,
      messageId: params.messageId,
    });
    const body = yield* decodeBody(MessageEditBody, request.body);

    yield* ensure(
      message.authorId === app.clientId && Option.isNone(message.webhook),
      DISCORD_EMULATOR_FAILURES.otherAuthor,
    );
    yield* editable(channel);
    yield* validContent(Option.getOrElse(body.content, () => ""));

    const revised = reviseMessage(state, { message, ...body });

    return {
      ...revised,
      value: ok(
        wireMessage({ state: revised.state, message: revised.value, viewerId: app.clientId }),
      ),
    };
  });

const removeMessage: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, params } = context;
    const { app, channel, granted } = yield* botInChannel(context, PermissionFlagsBits.ViewChannel);
    const message = yield* findMessage(state, {
      channelId: channel.id,
      messageId: params.messageId,
    });

    yield* ensure(
      (message.authorId === app.clientId && Option.isNone(message.webhook)) ||
        hasPermissions(granted, PermissionFlagsBits.ManageMessages),
      DISCORD_EMULATOR_FAILURES.missingPermissions,
    );

    return { ...deleteMessage(state, message), value: NO_CONTENT };
  });

export const MESSAGE_ROUTES: ReadonlyArray<DiscordEmulatorRoute> = [
  { method: "GET", path: "/channels/:channelId/messages", handle: listMessages },
  { method: "POST", path: "/channels/:channelId/messages", handle: createMessage },
  { method: "GET", path: "/channels/:channelId/messages/:messageId", handle: getMessage },
  { method: "PATCH", path: "/channels/:channelId/messages/:messageId", handle: editMessage },
  { method: "DELETE", path: "/channels/:channelId/messages/:messageId", handle: removeMessage },
];
