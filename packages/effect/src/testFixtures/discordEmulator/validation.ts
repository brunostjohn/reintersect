import type {
  EmulatedDiscordChannel,
  EmulatedDiscordUpload,
} from "#testFixtures/discordEmulator/types";
import { MessageFlags, PermissionFlagsBits } from "discord-api-types/v10";
import { Array, Either, Option } from "effect";
import { hasPermissions } from "#services/discord/connect/permissions";
import { hasOnlyBits, withBits } from "#testFixtures/discordEmulator/bits";
import {
  DISCORD_EMULATOR_FAILURES,
  ensure,
  invalidFormBody,
} from "#testFixtures/discordEmulator/replies";
import { isPostChannel, isThread } from "#testFixtures/discordEmulator/state";

const MAX_CONTENT_LENGTH = 2000;

const MAX_EMBEDS = 10;

const MAX_WEBHOOK_NAME_LENGTH = 80;

const SENDABLE_MESSAGE_FLAGS = Array.reduce(
  [MessageFlags.SuppressEmbeds, MessageFlags.SuppressNotifications, MessageFlags.IsComponentsV2],
  0,
  withBits,
);

const RESERVED_WEBHOOK_NAMES: ReadonlyArray<string> = ["clyde", "discord"];

interface MessageShape {
  readonly content: string;
  readonly embeds: ReadonlyArray<unknown>;
  readonly components: ReadonlyArray<unknown>;
  readonly uploads: ReadonlyArray<EmulatedDiscordUpload>;
}

export const validContent = (content: string) =>
  ensure(
    content.length <= MAX_CONTENT_LENGTH,
    invalidFormBody("content", "Must be 2000 or fewer in length."),
  );

export const validMessage = ({ content, embeds, components, uploads }: MessageShape) =>
  Either.gen(function* () {
    yield* validContent(content);
    yield* ensure(
      embeds.length <= MAX_EMBEDS,
      invalidFormBody("embeds", "Must be 10 or fewer in length."),
    );
    yield* ensure(
      content !== "" || embeds.length + components.length + uploads.length > 0,
      DISCORD_EMULATOR_FAILURES.emptyMessage,
    );
  });

export const validWebhookName = (field: string, name: string) =>
  Either.gen(function* () {
    yield* ensure(
      name.length > 0 && name.length <= MAX_WEBHOOK_NAME_LENGTH,
      invalidFormBody(field, "Must be between 1 and 80 in length."),
    );
    yield* ensure(
      !Array.some(RESERVED_WEBHOOK_NAMES, (reserved) => name.toLowerCase().includes(reserved)),
      invalidFormBody(field, "Username cannot contain a reserved word."),
    );
  });

export const validFlags = (flags: number) =>
  ensure(hasOnlyBits(flags, SENDABLE_MESSAGE_FLAGS), invalidFormBody("flags", "Invalid flags."));

export const sendable = (channel: EmulatedDiscordChannel, granted: bigint) =>
  Either.gen(function* () {
    yield* ensure(
      isThread(channel) || !isPostChannel(channel),
      DISCORD_EMULATOR_FAILURES.forumMessage,
    );
    yield* ensure(
      hasPermissions(granted, PermissionFlagsBits.ManageThreads) ||
        !Option.exists(channel.thread, ({ locked }) => locked),
      DISCORD_EMULATOR_FAILURES.threadLocked,
    );
  });

export const editable = ({ thread }: EmulatedDiscordChannel) =>
  ensure(
    !Option.exists(thread, ({ archived }) => archived),
    DISCORD_EMULATOR_FAILURES.threadArchived,
  );
