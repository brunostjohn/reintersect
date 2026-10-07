import type {
  DiscordEmulatorOutcome,
  DiscordEmulatorRouteHandler,
  DiscordEmulatorState,
  EmulatedDiscordChannel,
  EmulatedDiscordWebhook,
} from "#testFixtures/discordEmulator/types";
import { Either, Option } from "effect";
import { tokenWebhook, webhookThread } from "#testFixtures/discordEmulator/access";
import { decodeBody, WebhookExecuteBody } from "#testFixtures/discordEmulator/bodies";
import { sendMessage } from "#testFixtures/discordEmulator/messages";
import {
  DISCORD_EMULATOR_FAILURES,
  ensure,
  NO_CONTENT,
  ok,
} from "#testFixtures/discordEmulator/replies";
import {
  findChannel,
  followedBy,
  isPostChannel,
  transition,
} from "#testFixtures/discordEmulator/state";
import { openThread, validTags, validThreadName } from "#testFixtures/discordEmulator/threads";
import {
  sendable,
  validFlags,
  validMessage,
  validWebhookName,
} from "#testFixtures/discordEmulator/validation";
import { wireMessage } from "#testFixtures/discordEmulator/wire";

const NO_PERMISSIONS = 0n;

interface Placement {
  readonly target: EmulatedDiscordChannel;
  readonly starterId: Option.Option<string>;
}

interface PlacementOptions {
  readonly state: DiscordEmulatorState;
  readonly channel: EmulatedDiscordChannel;
  readonly webhook: EmulatedDiscordWebhook;
  readonly threadId: Option.Option<string>;
  readonly threadName: Option.Option<string>;
  readonly appliedTags: ReadonlyArray<string>;
}

const intoThread = ({ state, channel }: PlacementOptions, threadId: string) =>
  Either.gen(function* () {
    const target = yield* webhookThread({ state, channel, threadId });

    yield* sendable(target, NO_PERMISSIONS);

    return transition(state, { target, starterId: Option.none() } satisfies Placement);
  });

const intoNewPost = (
  { state, channel, webhook, appliedTags }: PlacementOptions,
  threadName: string,
) =>
  Either.gen(function* () {
    yield* ensure(isPostChannel(channel), DISCORD_EMULATOR_FAILURES.webhookThreadName);
    yield* validThreadName(threadName);
    yield* validTags(channel, appliedTags);

    return followedBy(
      openThread(state, { parent: channel, name: threadName, ownerId: webhook.id, appliedTags }),
      (next, target) =>
        transition(next, { target, starterId: Option.some(target.id) } satisfies Placement),
    );
  });

const intoChannel = ({ state, channel }: PlacementOptions) =>
  Either.map(ensure(!isPostChannel(channel), DISCORD_EMULATOR_FAILURES.forumWebhookTarget), () =>
    transition(state, { target: channel, starterId: Option.none() } satisfies Placement),
  );

const place = (options: PlacementOptions): DiscordEmulatorOutcome<Placement> =>
  Either.flatMap(
    ensure(
      Option.isNone(options.threadId) || Option.isNone(options.threadName),
      DISCORD_EMULATOR_FAILURES.forumWebhookBoth,
    ),
    () =>
      Option.match(options.threadId, {
        onSome: (threadId) => intoThread(options, threadId),
        onNone: () =>
          Option.match(options.threadName, {
            onSome: (threadName) => intoNewPost(options, threadName),
            onNone: () => intoChannel(options),
          }),
      }),
  );

export const executeWebhook: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request } = context;
    const webhook = yield* tokenWebhook(context);
    const channel = yield* findChannel(state, webhook.channelId);
    const body = yield* decodeBody(WebhookExecuteBody, request.body);

    const username = Option.getOrElse(body.username, () => webhook.name);

    yield* validMessage({ ...body, uploads: request.uploads });
    yield* validFlags(body.flags);
    yield* validWebhookName("username", username);

    const placed = yield* place({
      state,
      channel,
      webhook,
      threadId: Option.fromNullable(request.query.thread_id),
      threadName: body.threadName,
      appliedTags: body.appliedTags,
    });
    const sent = followedBy(placed, (next, { target, starterId }) =>
      sendMessage(next, {
        id: Option.getOrUndefined(starterId),
        channel: target,
        authorId: webhook.id,
        webhook: Option.some({ webhookId: webhook.id, username, avatarUrl: body.avatarUrl }),
        applicationId: Option.some(webhook.applicationId),
        content: body.content,
        embeds: body.embeds,
        components: body.components,
        uploads: request.uploads,
        allowedMentions: body.allowedMentions,
        flags: body.flags,
      }),
    );

    return {
      ...sent,
      value:
        request.query.wait === "true"
          ? ok(wireMessage({ state: sent.state, message: sent.value }))
          : NO_CONTENT,
    };
  });
