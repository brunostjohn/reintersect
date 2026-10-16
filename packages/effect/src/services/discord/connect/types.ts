import type { REST, RouteLike } from "@discordjs/rest";
import type {
  APIEmbed,
  APIMessageTopLevelComponent,
  RESTAPIAttachment,
  RESTPatchAPIInteractionOriginalResponseJSONBody,
  RESTPostAPIApplicationCommandsJSONBody,
  RESTPostAPIInteractionCallbackJSONBody,
} from "discord-api-types/v10";
import type { Effect, Option, Redacted, Schema } from "effect";
import type { DiscordNotConfiguredError, DiscordOperation } from "#errors/discord";
import type {
  DiscordGuildSummary,
  DiscordPermissionOverwrite,
  DiscordRole,
} from "#services/discord/types";
import type {
  DiscordConnectChannelSchema,
  DiscordGatewayBotSchema,
  DiscordIdentitySchema,
  DiscordRegisteredCommandSchema,
  DiscordWebhookSchema,
} from "./schema";

export type DiscordIdentity = Schema.Schema.Type<typeof DiscordIdentitySchema>;

export type DiscordConnectChannel = Schema.Schema.Type<typeof DiscordConnectChannelSchema>;

export type DiscordGatewayBot = Schema.Schema.Type<typeof DiscordGatewayBotSchema>;

export type DiscordWebhook = Schema.Schema.Type<typeof DiscordWebhookSchema>;

export type DiscordRegisteredCommand = Schema.Schema.Type<typeof DiscordRegisteredCommandSchema>;

export type DiscordMessageComponent = APIMessageTopLevelComponent;

export type DiscordEmbedBody = APIEmbed;

export type DiscordInteractionResponse = RESTPostAPIInteractionCallbackJSONBody;

export type DiscordInteractionResponseEdit = RESTPatchAPIInteractionOriginalResponseJSONBody;

export type DiscordCommandDefinition = RESTPostAPIApplicationCommandsJSONBody;

export type DiscordAutoArchiveMinutes = 60 | 1440 | 4320 | 10_080;

export type DiscordDeliveryFailure =
  | { readonly kind: "rateLimited"; readonly retryAfterMs: number }
  | { readonly kind: "peerTerminal"; readonly code: string }
  | { readonly kind: "rowTerminal"; readonly code: string }
  | { readonly kind: "retryable"; readonly code: string }
  | { readonly kind: "done"; readonly code: string };

export interface DiscordConnectClient {
  readonly rest: REST;
  readonly apiBaseUrl: string;
  readonly gatewayUrl: Option.Option<string>;
  readonly clientId: Effect.Effect<string, DiscordNotConfiguredError>;
  readonly clientSecret: Effect.Effect<Redacted.Redacted<string>, DiscordNotConfiguredError>;
  readonly botToken: Effect.Effect<Redacted.Redacted<string>, DiscordNotConfiguredError>;
}

export type DiscordQuery = Readonly<Record<string, string | number | boolean | undefined>>;

export interface DiscordConnectCall {
  readonly operation: DiscordOperation;
  readonly method: "post" | "put" | "patch" | "delete";
  readonly route: RouteLike;
  readonly query?: DiscordQuery;
  readonly body?: unknown;
}

export interface DiscordConnectSendCall<A, I> extends DiscordConnectCall {
  readonly schema: Schema.Schema<A, I>;
}

export interface DiscordConnectReadCall<A, I> {
  readonly operation: DiscordOperation;
  readonly schema: Schema.Schema<A, I>;
  readonly route: RouteLike;
  readonly query?: DiscordQuery;
}

export interface DiscordConnectInstall {
  readonly guild: DiscordGuildSummary;
  readonly installer: DiscordIdentity;
}

export interface DiscordConnectInstallUrlOptions {
  readonly state: string;
  readonly redirectUri: string;
  readonly permissions: bigint;
  readonly guildId?: string;
}

export interface DiscordConnectIdentifyUrlOptions {
  readonly state: string;
  readonly redirectUri: string;
}

export interface DiscordConnectExchangeCodeOptions {
  readonly code: string;
  readonly redirectUri: string;
}

export interface DiscordConnectMessagesOptions {
  readonly channelId: string;
  readonly limit: number;
  readonly after?: string;
  readonly before?: string;
}

export interface DiscordAllowedMentions {
  readonly users: ReadonlyArray<string>;
}

export interface DiscordUploadFile {
  readonly name: string;
  readonly data: Uint8Array;
  readonly contentType: string;
}

export interface DiscordMessageEdit {
  readonly content?: string;
  readonly embeds?: ReadonlyArray<DiscordEmbedBody>;
  readonly components?: ReadonlyArray<DiscordMessageComponent>;
  readonly allowedMentions: DiscordAllowedMentions;
}

export interface DiscordMessageContent extends DiscordMessageEdit {
  readonly flags?: number;
}

export interface DiscordCreateWebhookOptions {
  readonly channelId: string;
  readonly name: string;
}

export interface DiscordExecuteWebhookOptions extends DiscordMessageContent {
  readonly webhook: DiscordWebhook;
  readonly username: string;
  readonly avatarUrl?: string;
  readonly threadId?: string;
  readonly threadName?: string;
  readonly appliedTags?: ReadonlyArray<string>;
  readonly files?: ReadonlyArray<DiscordUploadFile>;
}

export interface DiscordEditWebhookMessageOptions extends DiscordMessageEdit {
  readonly flags?: number;
  readonly webhook: DiscordWebhook;
  readonly messageId: string;
  readonly threadId?: string;
  readonly files?: ReadonlyArray<DiscordUploadFile>;
  readonly attachments?: ReadonlyArray<RESTAPIAttachment>;
}

export interface DiscordDeleteWebhookMessageOptions {
  readonly webhook: DiscordWebhook;
  readonly messageId: string;
  readonly threadId?: string;
}

export interface DiscordDeleteWebhookOptions {
  readonly webhookId: string;
}

export interface DiscordCreateBotMessageOptions extends DiscordMessageContent {
  readonly channelId: string;
}

export interface DiscordEditBotMessageOptions extends DiscordMessageEdit {
  readonly channelId: string;
  readonly messageId: string;
}

export interface DiscordCreateForumPostOptions {
  readonly channelId: string;
  readonly name: string;
  readonly message: DiscordMessageContent;
  readonly appliedTags: ReadonlyArray<string>;
}

export interface DiscordCreatedForumPost {
  readonly threadId: string;
  readonly messageId: string;
}

export interface DiscordStartThreadOptions {
  readonly channelId: string;
  readonly messageId: string;
  readonly name: string;
  readonly autoArchiveMinutes: DiscordAutoArchiveMinutes;
}

export interface DiscordModifyThreadOptions {
  readonly threadId: string;
  readonly archived?: boolean;
  readonly name?: string;
}

export interface DiscordReactionEmoji {
  readonly name: string;
  readonly id?: string;
}

export interface DiscordReactionOptions {
  readonly channelId: string;
  readonly messageId: string;
  readonly emoji: DiscordReactionEmoji;
}

export interface DiscordInteractionCallbackOptions {
  readonly id: string;
  readonly token: Redacted.Redacted<string>;
  readonly body: DiscordInteractionResponse;
}

export interface DiscordEditInteractionResponseOptions {
  readonly token: Redacted.Redacted<string>;
  readonly body: DiscordInteractionResponseEdit;
}

export interface DiscordChannelPermissionsOptions {
  readonly guildId: string;
  readonly ownerId: Option.Option<string>;
  readonly roles: ReadonlyArray<Pick<DiscordRole, "id" | "permissions">>;
  readonly member: {
    readonly userId: string;
    readonly roleIds: ReadonlyArray<string>;
  };
  readonly overwrites: ReadonlyArray<
    Pick<DiscordPermissionOverwrite, "id" | "type" | "allow" | "deny">
  >;
}
