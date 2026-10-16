import type {
  DiscordEmulatorRoute,
  DiscordEmulatorRouteContext,
  DiscordEmulatorRouteHandler,
  DiscordEmulatorState,
  EmulatedDiscordWebhook,
} from "#testFixtures/discordEmulator/types";
import { PermissionFlagsBits } from "discord-api-types/v10";
import { Array, Either, Option, pipe } from "effect";
import {
  authenticateBot,
  botInChannel,
  requirePermissions,
  tokenWebhook,
  webhookTarget,
} from "#testFixtures/discordEmulator/access";
import {
  decodeBody,
  WebhookCreateBody,
  WebhookMessageEditBody,
} from "#testFixtures/discordEmulator/bodies";
import { webhooksEvent } from "#testFixtures/discordEmulator/events";
import {
  deleteMessage,
  reviseMessage,
  reviseWebhookAttachments,
} from "#testFixtures/discordEmulator/messages";
import {
  DISCORD_EMULATOR_FAILURES,
  ensure,
  NO_CONTENT,
  ok,
} from "#testFixtures/discordEmulator/replies";
import { mintId } from "#testFixtures/discordEmulator/snowflake";
import {
  findChannel,
  findMessage,
  findWebhook,
  isThread,
  transition,
} from "#testFixtures/discordEmulator/state";
import { editable, validContent, validWebhookName } from "#testFixtures/discordEmulator/validation";
import { executeWebhook } from "#testFixtures/discordEmulator/webhookExecute";
import { wireMessage, wireWebhook } from "#testFixtures/discordEmulator/wire";

const MAX_CHANNEL_WEBHOOKS = 15;

const WEBHOOK_TOKEN_PREFIX = "emulated-discord-webhook-token-";

const withoutWebhook = (
  state: DiscordEmulatorState,
  { id, guildId, channelId }: EmulatedDiscordWebhook,
) => ({
  state: { ...state, webhooks: Array.filter(state.webhooks, (webhook) => webhook.id !== id) },
  value: NO_CONTENT,
  dispatches: [webhooksEvent(guildId, channelId)],
});

const webhookMessage = (context: DiscordEmulatorRouteContext) =>
  Either.gen(function* () {
    const webhook = yield* tokenWebhook(context);
    const target = yield* webhookTarget(context, webhook);
    const message = yield* Either.filterOrLeft(
      findMessage(context.state, { channelId: target.id, messageId: context.params.messageId }),
      ({ webhook: author }) => Option.exists(author, ({ webhookId }) => webhookId === webhook.id),
      () => DISCORD_EMULATOR_FAILURES.unknownMessage,
    );

    return { target, message };
  });

const botWebhook = ({ state, request, params }: DiscordEmulatorRouteContext) =>
  Either.gen(function* () {
    const app = yield* authenticateBot(request);
    const webhook = yield* findWebhook(state, params.webhookId);
    const channel = yield* findChannel(state, webhook.channelId);

    yield* requirePermissions({
      state,
      channel,
      userId: app.clientId,
      required: PermissionFlagsBits.ManageWebhooks,
    });

    return webhook;
  });

const createWebhook: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request } = context;
    const { app, channel } = yield* botInChannel(context, PermissionFlagsBits.ManageWebhooks);
    const body = yield* decodeBody(WebhookCreateBody, request.body);

    yield* ensure(!isThread(channel), DISCORD_EMULATOR_FAILURES.channelType);
    yield* validWebhookName("name", body.name);
    yield* ensure(
      Array.filter(state.webhooks, ({ channelId }) => channelId === channel.id).length <
        MAX_CHANNEL_WEBHOOKS,
      DISCORD_EMULATOR_FAILURES.maxWebhooks,
    );

    const [id, minted] = mintId(state);
    const webhook: EmulatedDiscordWebhook = {
      id,
      token: `${WEBHOOK_TOKEN_PREFIX}${id}`,
      channelId: channel.id,
      guildId: channel.guildId,
      name: body.name,
      applicationId: app.clientId,
    };
    const next = { ...minted, webhooks: Array.append(minted.webhooks, webhook) };

    return {
      state: next,
      value: ok(wireWebhook(next, webhook)),
      dispatches: [webhooksEvent(channel.guildId, channel.id)],
    };
  });

const channelWebhooks: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state } = context;
    const { channel } = yield* botInChannel(context, PermissionFlagsBits.ManageWebhooks);

    return transition(
      state,
      ok(
        pipe(
          state.webhooks,
          Array.filter(({ channelId }) => channelId === channel.id),
          Array.map((webhook) => wireWebhook(state, webhook)),
        ),
      ),
    );
  });

const getWebhook: DiscordEmulatorRouteHandler = (context) =>
  Either.map(botWebhook(context), (webhook) =>
    transition(context.state, ok(wireWebhook(context.state, webhook))),
  );

const deleteWebhook: DiscordEmulatorRouteHandler = (context) =>
  Either.map(botWebhook(context), (webhook) => withoutWebhook(context.state, webhook));

const deleteWebhookWithToken: DiscordEmulatorRouteHandler = (context) =>
  Either.map(tokenWebhook(context), (webhook) => withoutWebhook(context.state, webhook));

const editWebhookMessage: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request } = context;
    const { target, message } = yield* webhookMessage(context);
    const body = yield* decodeBody(WebhookMessageEditBody, request.body);

    yield* editable(target);
    yield* validContent(Option.getOrElse(body.content, () => ""));

    const { attachments: descriptors, ...patch } = body;
    const { state: attachmentState, attachments } = reviseWebhookAttachments(state, {
      message,
      descriptors,
      uploads: request.uploads,
    });
    const revised = reviseMessage(attachmentState, { message, ...patch, attachments });

    return { ...revised, value: ok(wireMessage({ state: revised.state, message: revised.value })) };
  });

const deleteWebhookMessage: DiscordEmulatorRouteHandler = (context) =>
  Either.map(webhookMessage(context), ({ message }) => ({
    ...deleteMessage(context.state, message),
    value: NO_CONTENT,
  }));

export const WEBHOOK_ROUTES: ReadonlyArray<DiscordEmulatorRoute> = [
  { method: "POST", path: "/channels/:channelId/webhooks", handle: createWebhook },
  { method: "GET", path: "/channels/:channelId/webhooks", handle: channelWebhooks },
  { method: "GET", path: "/webhooks/:webhookId", handle: getWebhook },
  { method: "DELETE", path: "/webhooks/:webhookId", handle: deleteWebhook },
  { method: "DELETE", path: "/webhooks/:webhookId/:token", handle: deleteWebhookWithToken },
  { method: "POST", path: "/webhooks/:webhookId/:token", handle: executeWebhook },
  {
    method: "PATCH",
    path: "/webhooks/:webhookId/:token/messages/:messageId",
    handle: editWebhookMessage,
  },
  {
    method: "DELETE",
    path: "/webhooks/:webhookId/:token/messages/:messageId",
    handle: deleteWebhookMessage,
  },
];
