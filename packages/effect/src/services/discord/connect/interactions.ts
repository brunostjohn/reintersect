import type {
  DiscordCommandDefinition,
  DiscordConnectClient,
  DiscordEditInteractionResponseOptions,
  DiscordInteractionCallbackOptions,
} from "./types";
import { Routes } from "discord-api-types/v10";
import { Effect, Redacted, Schema } from "effect";
import { DiscordCreatedMessageSchema } from "#services/discord/schema";
import { botSend, tokenExecute, tokenSend } from "./client";
import { DiscordRegisteredCommandSchema } from "./schema";

export const makeInteractions = (client: DiscordConnectClient) => ({
  interactionCallback: Effect.fn("discord.connect.interactionCallback")(function* ({
    id,
    token,
    body,
  }: DiscordInteractionCallbackOptions) {
    yield* Effect.annotateCurrentSpan("discord.interaction_id", id);

    yield* tokenExecute(client, {
      operation: "interactionCallback",
      method: "post",
      route: Routes.interactionCallback(id, Redacted.value(token)),
      body,
    });
  }),
  editOriginalInteractionResponse: Effect.fn("discord.connect.editOriginalInteractionResponse")(
    function* ({ token, body }: DiscordEditInteractionResponseOptions) {
      const applicationId = yield* client.clientId;

      return yield* tokenSend(client, {
        operation: "editOriginalInteractionResponse",
        schema: DiscordCreatedMessageSchema,
        method: "patch",
        route: Routes.webhookMessage(applicationId, Redacted.value(token)),
        body,
      });
    },
  ),
  bulkOverwriteGlobalCommands: Effect.fn("discord.connect.bulkOverwriteGlobalCommands")(function* (
    commands: ReadonlyArray<DiscordCommandDefinition>,
  ) {
    const applicationId = yield* client.clientId;

    const registered = yield* botSend(client, {
      operation: "bulkOverwriteGlobalCommands",
      schema: Schema.Array(DiscordRegisteredCommandSchema),
      method: "put",
      route: Routes.applicationCommands(applicationId),
      body: commands,
    });
    yield* Effect.annotateCurrentSpan("discord.count", registered.length);

    return registered;
  }),
});
