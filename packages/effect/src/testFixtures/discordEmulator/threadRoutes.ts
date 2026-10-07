import type {
  DiscordEmulatorRoute,
  DiscordEmulatorRouteHandler,
} from "#testFixtures/discordEmulator/types";
import { MessageFlags, PermissionFlagsBits } from "discord-api-types/v10";
import { Array, Either, Option } from "effect";
import { hasPermissions } from "#services/discord/connect/permissions";
import { botInChannel } from "#testFixtures/discordEmulator/access";
import { withBits } from "#testFixtures/discordEmulator/bits";
import {
  decodeBody,
  ForumPostBody,
  ThreadFromMessageBody,
  ThreadPatchBody,
} from "#testFixtures/discordEmulator/bodies";
import { replaceMessage, sendMessage } from "#testFixtures/discordEmulator/messages";
import { DISCORD_EMULATOR_FAILURES, ensure, ok } from "#testFixtures/discordEmulator/replies";
import {
  findMessage,
  followedBy,
  isPostChannel,
  isThread,
  transition,
} from "#testFixtures/discordEmulator/state";
import {
  openThread,
  reviseThread,
  validAutoArchive,
  validTags,
  validThreadName,
} from "#testFixtures/discordEmulator/threads";
import { validFlags, validMessage } from "#testFixtures/discordEmulator/validation";
import { wireChannel, wireMessage } from "#testFixtures/discordEmulator/wire";

const created = (body: unknown) => ({ status: 201, body });

const startFromMessage: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request, params } = context;
    const { app, channel } = yield* botInChannel(context, PermissionFlagsBits.CreatePublicThreads);
    const message = yield* findMessage(state, {
      channelId: channel.id,
      messageId: params.messageId,
    });
    const body = yield* decodeBody(ThreadFromMessageBody, request.body);

    yield* ensure(
      !(isThread(channel) || isPostChannel(channel)),
      DISCORD_EMULATOR_FAILURES.channelType,
    );
    yield* ensure(
      !Array.some(state.channels, ({ id }) => id === message.id),
      DISCORD_EMULATOR_FAILURES.threadExists,
    );
    yield* validThreadName(body.name);
    yield* validAutoArchive(body.autoArchiveMinutes);

    const opened = followedBy(
      openThread(state, {
        id: message.id,
        parent: channel,
        name: body.name,
        ownerId: app.clientId,
        autoArchiveMinutes: Option.getOrUndefined(body.autoArchiveMinutes),
      }),
      (next, thread) =>
        followedBy(
          replaceMessage(next, {
            ...message,
            flags: withBits(message.flags, MessageFlags.HasThread),
          }),
          (flagged) => transition(flagged, thread),
        ),
    );

    return { ...opened, value: created(wireChannel(opened.state, opened.value)) };
  });

const createPost: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request } = context;
    const { app, channel } = yield* botInChannel(context, PermissionFlagsBits.SendMessages);
    const body = yield* decodeBody(ForumPostBody, request.body);

    yield* ensure(
      isPostChannel(channel) && !isThread(channel),
      DISCORD_EMULATOR_FAILURES.channelType,
    );
    yield* validThreadName(body.name);
    yield* validAutoArchive(body.autoArchiveMinutes);
    yield* validTags(channel, body.appliedTags);
    yield* validMessage({ ...body.message, uploads: request.uploads });
    yield* validFlags(body.message.flags);

    const posted = followedBy(
      openThread(state, {
        parent: channel,
        name: body.name,
        ownerId: app.clientId,
        appliedTags: body.appliedTags,
        autoArchiveMinutes: Option.getOrUndefined(body.autoArchiveMinutes),
      }),
      (next, thread) =>
        followedBy(
          sendMessage(next, {
            id: thread.id,
            channel: thread,
            authorId: app.clientId,
            content: body.message.content,
            embeds: body.message.embeds,
            components: body.message.components,
            uploads: request.uploads,
            allowedMentions: body.message.allowedMentions,
            flags: body.message.flags,
          }),
          (sent, message) => transition(sent, { thread, message }),
        ),
    );

    return {
      ...posted,
      value: created({
        ...wireChannel(posted.state, posted.value.thread),
        message: wireMessage({
          state: posted.state,
          message: posted.value.message,
          viewerId: app.clientId,
        }),
      }),
    };
  });

const modifyThread: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request } = context;
    const { app, channel, granted } = yield* botInChannel(context, PermissionFlagsBits.ViewChannel);
    const thread = yield* Either.fromOption(
      channel.thread,
      () => DISCORD_EMULATOR_FAILURES.channelType,
    );
    const body = yield* decodeBody(ThreadPatchBody, request.body);

    const manages = hasPermissions(granted, PermissionFlagsBits.ManageThreads);
    const unarchiveOnly =
      Option.contains(body.archived, false) &&
      Option.isNone(body.name) &&
      Option.isNone(body.locked) &&
      Option.isNone(body.appliedTags);

    yield* ensure(manages || !thread.locked, DISCORD_EMULATOR_FAILURES.threadLocked);
    yield* ensure(
      manages ||
        thread.ownerId === app.clientId ||
        (unarchiveOnly && hasPermissions(granted, PermissionFlagsBits.SendMessagesInThreads)),
      DISCORD_EMULATOR_FAILURES.missingPermissions,
    );
    yield* ensure(
      !thread.archived || Option.contains(body.archived, false),
      DISCORD_EMULATOR_FAILURES.threadArchived,
    );
    yield* Option.match(body.name, { onNone: () => Either.void, onSome: validThreadName });

    const revised = reviseThread(state, { thread: channel, ...body });

    return { ...revised, value: ok(wireChannel(revised.state, revised.value)) };
  });

export const THREAD_ROUTES: ReadonlyArray<DiscordEmulatorRoute> = [
  {
    method: "POST",
    path: "/channels/:channelId/messages/:messageId/threads",
    handle: startFromMessage,
  },
  { method: "POST", path: "/channels/:channelId/threads", handle: createPost },
  { method: "PATCH", path: "/channels/:channelId", handle: modifyThread },
];
