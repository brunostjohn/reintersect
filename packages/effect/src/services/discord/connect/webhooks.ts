import type {
  DiscordConnectClient,
  DiscordCreateWebhookOptions,
  DiscordDeleteWebhookMessageOptions,
  DiscordDeleteWebhookOptions,
  DiscordEditWebhookMessageOptions,
  DiscordExecuteWebhookOptions,
} from "./types";
import { Routes } from "discord-api-types/v10";
import { Effect, Redacted } from "effect";
import { DiscordCreatedMessageSchema } from "#services/discord/schema";
import { messageBody, webhookAttachments, withComponents } from "./body";
import { botExecute, botSend, tokenExecute, tokenSend } from "./client";
import { DiscordWebhookSchema } from "./schema";

export const makeWebhooks = (client: DiscordConnectClient) => ({
  createWebhook: Effect.fn("discord.connect.createWebhook")(function* ({
    channelId,
    name,
  }: DiscordCreateWebhookOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    return yield* botSend(client, {
      operation: "createWebhook",
      schema: DiscordWebhookSchema,
      method: "post",
      route: Routes.channelWebhooks(channelId),
      body: { name },
    });
  }),
  executeWebhook: Effect.fn("discord.connect.executeWebhook")(function* ({
    webhook,
    username,
    avatarUrl,
    threadId,
    threadName,
    appliedTags,
    files,
    ...message
  }: DiscordExecuteWebhookOptions) {
    yield* Effect.annotateCurrentSpan("discord.webhook_id", webhook.id);

    return yield* tokenSend(client, {
      operation: "executeWebhook",
      schema: DiscordCreatedMessageSchema,
      method: "post",
      route: Routes.webhook(webhook.id, Redacted.value(webhook.token)),
      query: { wait: true, thread_id: threadId, with_components: withComponents(message) },
      files,
      body: {
        ...messageBody(message),
        username,
        avatar_url: avatarUrl,
        thread_name: threadName,
        applied_tags: appliedTags,
        attachments: webhookAttachments(undefined, files),
      },
    });
  }),
  editWebhookMessage: Effect.fn("discord.connect.editWebhookMessage")(function* ({
    webhook,
    messageId,
    threadId,
    files,
    attachments,
    ...message
  }: DiscordEditWebhookMessageOptions) {
    yield* Effect.annotateCurrentSpan("discord.webhook_id", webhook.id);

    return yield* tokenSend(client, {
      operation: "editWebhookMessage",
      schema: DiscordCreatedMessageSchema,
      method: "patch",
      route: Routes.webhookMessage(webhook.id, Redacted.value(webhook.token), messageId),
      query: { thread_id: threadId, with_components: withComponents(message) },
      files,
      body: {
        ...messageBody(message),
        attachments: webhookAttachments(attachments, files),
      },
    });
  }),
  deleteWebhookMessage: Effect.fn("discord.connect.deleteWebhookMessage")(function* ({
    webhook,
    messageId,
    threadId,
  }: DiscordDeleteWebhookMessageOptions) {
    yield* Effect.annotateCurrentSpan("discord.webhook_id", webhook.id);

    yield* tokenExecute(client, {
      operation: "deleteWebhookMessage",
      method: "delete",
      route: Routes.webhookMessage(webhook.id, Redacted.value(webhook.token), messageId),
      query: { thread_id: threadId },
    });
  }),
  deleteWebhook: Effect.fn("discord.connect.deleteWebhook")(function* ({
    webhookId,
  }: DiscordDeleteWebhookOptions) {
    yield* Effect.annotateCurrentSpan("discord.webhook_id", webhookId);

    yield* botExecute(client, {
      operation: "deleteWebhook",
      method: "delete",
      route: Routes.webhook(webhookId),
    });
  }),
});
