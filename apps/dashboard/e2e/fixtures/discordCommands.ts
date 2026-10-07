import type { FakeDiscordInteractionSeed } from "$e2e/fakeDiscord/types";
import { expect } from "@playwright/test";
import { Array, Option, Schema } from "effect";
import {
  readDiscordInteractionResponses,
  sendDiscordInteraction,
} from "$e2e/fakeDiscord/connectClient";
import { CONNECT_DELIVERY_TIMEOUT } from "$e2e/fixtures/connect";

const DEFERRED_EPHEMERAL_REPLY = { type: 5, data: { flags: 64 } };

const DEFERRED_UPDATE = { type: 6 };

const DiscordButtonSchema = Schema.Struct({
  label: Schema.optional(Schema.String),
  url: Schema.optional(Schema.String),
  custom_id: Schema.optional(Schema.String),
});

const DiscordReplySchema = Schema.Struct({
  content: Schema.optionalWith(Schema.String, { default: () => "" }),
  components: Schema.optionalWith(
    Schema.Array(Schema.Struct({ components: Schema.Array(DiscordButtonSchema) })),
    { default: () => [] },
  ),
});

export type DiscordReply = typeof DiscordReplySchema.Type;

const editedReply = async (token: string) =>
  Array.findLast(await readDiscordInteractionResponses(token), ({ kind }) => kind === "edit").pipe(
    Option.flatMap(({ body }) => Schema.decodeUnknownOption(DiscordReplySchema)(body)),
  );

const awaitReply = async (token: string, description: string) => {
  await expect
    .poll(async () => Option.isSome(await editedReply(token)), {
      message: description,
      timeout: CONNECT_DELIVERY_TIMEOUT,
    })
    .toBe(true);

  return Option.getOrThrow(await editedReply(token));
};

const interact = async (seed: FakeDiscordInteractionSeed, description: string) => {
  const interaction = await sendDiscordInteraction(seed);

  expect(interaction.status, "the backend accepts the signed interaction").toBe(200);
  expect(interaction.body).toEqual(
    seed.kind === "command" ? DEFERRED_EPHEMERAL_REPLY : DEFERRED_UPDATE,
  );

  return { interaction, reply: await awaitReply(interaction.token, description) };
};

interface RunDiscordCommandOptions {
  readonly as: string;
  readonly channelId: string;
  readonly subcommand: string;
}

export const runDiscordCommand = ({ as, channelId, subcommand }: RunDiscordCommandOptions) =>
  interact(
    { kind: "command", as, channelId, subcommand },
    `/reintersect ${subcommand} gets an answer`,
  );

interface PressDiscordButtonOptions {
  readonly as: string;
  readonly channelId: string;
  readonly customId: string;
  readonly messageId: string;
}

export const pressDiscordButton = ({
  as,
  channelId,
  customId,
  messageId,
}: PressDiscordButtonOptions) =>
  interact(
    { kind: "component", as, channelId, customId, messageId },
    `pressing ${customId} gets an answer`,
  );

export const buttonsOf = (reply: DiscordReply) =>
  Array.flatMap(reply.components, ({ components }) => components);

export const buttonWithId = (reply: DiscordReply, prefix: string) =>
  Option.getOrThrow(
    Array.findFirst(buttonsOf(reply), ({ custom_id }) => custom_id?.startsWith(prefix) ?? false),
  );
