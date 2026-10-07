import type { DiscordEmulatorReply } from "#testFixtures/discordEmulator/types";
import { Either } from "effect";

const refusal =
  (status: number) =>
  (code: number, message: string): DiscordEmulatorReply => ({ status, body: { message, code } });

const badRequest = refusal(400);

const unauthorized = refusal(401);

const forbidden = refusal(403);

const notFound = refusal(404);

export const DISCORD_EMULATOR_FAILURES = {
  unauthorized: unauthorized(0, "401: Unauthorized"),
  notFound: notFound(0, "404: Not Found"),
  unknownChannel: notFound(10_003, "Unknown Channel"),
  unknownGuild: notFound(10_004, "Unknown Guild"),
  unknownMember: notFound(10_007, "Unknown Member"),
  unknownMessage: notFound(10_008, "Unknown Message"),
  unknownUser: notFound(10_013, "Unknown User"),
  unknownEmoji: badRequest(10_014, "Unknown Emoji"),
  unknownWebhook: notFound(10_015, "Unknown Webhook"),
  maxWebhooks: badRequest(30_007, "Maximum number of webhooks reached (15)"),
  maxReactions: badRequest(30_010, "Maximum number of reactions reached (20)"),
  forumMessage: badRequest(40_058, "Cannot send a message in a forum channel"),
  interactionAcknowledged: badRequest(40_060, "Interaction has already been acknowledged."),
  tagRequired: badRequest(40_067, "A tag is required to create a forum post in this channel"),
  missingAccess: forbidden(50_001, "Missing Access"),
  otherAuthor: forbidden(50_005, "Cannot edit a message authored by another user"),
  emptyMessage: badRequest(50_006, "Cannot send an empty message"),
  missingPermissions: forbidden(50_013, "Missing Permissions"),
  channelType: badRequest(50_024, "Cannot execute action on this channel type"),
  invalidWebhookToken: unauthorized(50_027, "Invalid Webhook Token"),
  threadArchived: badRequest(50_083, "Thread is archived"),
  threadExists: badRequest(160_004, "A thread has already been created for this message"),
  threadLocked: badRequest(160_005, "The thread is locked"),
  forumWebhookTarget: badRequest(
    220_001,
    "Webhooks posted to forum channels must have a thread_name or thread_id",
  ),
  forumWebhookBoth: badRequest(
    220_002,
    "Webhooks posted to forum channels cannot have both a thread_name and thread_id",
  ),
  webhookThreadName: badRequest(220_003, "Webhooks can only create threads in forum channels"),
  invalidClient: { status: 401, body: { error: "invalid_client" } },
  invalidGrant: { status: 400, body: { error: "invalid_grant" } },
} satisfies Record<string, DiscordEmulatorReply>;

export const invalidFormBody = (field: string, message: string): DiscordEmulatorReply => ({
  status: 400,
  body: {
    message: "Invalid Form Body",
    code: 50_035,
    errors: { [field]: { _errors: [{ code: "BASE_TYPE_INVALID", message }] } },
  },
});

export const ensure = (
  holds: boolean,
  refused: DiscordEmulatorReply,
): Either.Either<void, DiscordEmulatorReply> => (holds ? Either.void : Either.left(refused));

export const ok = (body: unknown): DiscordEmulatorReply => ({ status: 200, body });

export const NO_CONTENT: DiscordEmulatorReply = { status: 204 };
