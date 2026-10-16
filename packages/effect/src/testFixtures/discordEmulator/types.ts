import type { ResponseLike } from "@discordjs/rest";
import type { Effect, Either, Option } from "effect";

export interface DiscordEmulatorApp {
  readonly name: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly botToken: string;
  readonly botUsername: string;
}

export interface EmulatedDiscordUser {
  readonly id: string;
  readonly username: string;
  readonly globalName: Option.Option<string>;
  readonly avatar: Option.Option<string>;
  readonly bot: boolean;
}

export interface EmulatedDiscordGuild {
  readonly id: string;
  readonly name: string;
  readonly icon: Option.Option<string>;
  readonly ownerId: string;
}

export interface EmulatedDiscordRole {
  readonly id: string;
  readonly guildId: string;
  readonly name: string;
  readonly permissions: string;
  readonly position: number;
  readonly managed: boolean;
}

export interface EmulatedDiscordMember {
  readonly guildId: string;
  readonly userId: string;
  readonly nick: Option.Option<string>;
  readonly roleIds: ReadonlyArray<string>;
  readonly joinedAt: string;
}

export interface EmulatedDiscordOverwrite {
  readonly id: string;
  readonly type: number;
  readonly allow: string;
  readonly deny: string;
}

export interface EmulatedDiscordTag {
  readonly id: string;
  readonly name: string;
  readonly moderated: boolean;
}

export interface EmulatedDiscordThread {
  readonly ownerId: string;
  readonly archived: boolean;
  readonly locked: boolean;
  readonly autoArchiveMinutes: number;
  readonly archiveTimestamp: string;
  readonly createTimestamp: string;
  readonly appliedTags: ReadonlyArray<string>;
}

export interface EmulatedDiscordChannel {
  readonly id: string;
  readonly guildId: string;
  readonly type: number;
  readonly name: string;
  readonly topic: Option.Option<string>;
  readonly parentId: Option.Option<string>;
  readonly position: number;
  readonly overwrites: ReadonlyArray<EmulatedDiscordOverwrite>;
  readonly availableTags: ReadonlyArray<EmulatedDiscordTag>;
  readonly flags: number;
  readonly lastMessageId: Option.Option<string>;
  readonly thread: Option.Option<EmulatedDiscordThread>;
}

export interface EmulatedDiscordWebhookAuthor {
  readonly webhookId: string;
  readonly username: string;
  readonly avatarUrl: Option.Option<string>;
}

export interface EmulatedDiscordEmoji {
  readonly id: Option.Option<string>;
  readonly name: string;
}

export interface EmulatedDiscordReaction {
  readonly emoji: EmulatedDiscordEmoji;
  readonly userIds: ReadonlyArray<string>;
}

export interface EmulatedDiscordAttachment {
  readonly id: string;
  readonly filename: string;
  readonly contentType: Option.Option<string>;
  readonly size: number;
}

export interface EmulatedDiscordAttachmentDescriptor {
  readonly id: string | number;
  readonly filename?: string;
}

export interface EmulatedDiscordAllowedMentions {
  readonly parse: ReadonlyArray<string>;
  readonly users: ReadonlyArray<string>;
  readonly roles: ReadonlyArray<string>;
}

export interface EmulatedDiscordMessage {
  readonly id: string;
  readonly channelId: string;
  readonly guildId: string;
  readonly type: number;
  readonly content: string;
  readonly authorId: string;
  readonly webhook: Option.Option<EmulatedDiscordWebhookAuthor>;
  readonly applicationId: Option.Option<string>;
  readonly timestamp: string;
  readonly editedTimestamp: Option.Option<string>;
  readonly pinned: boolean;
  readonly embeds: ReadonlyArray<unknown>;
  readonly components: ReadonlyArray<unknown>;
  readonly attachments: ReadonlyArray<EmulatedDiscordAttachment>;
  readonly allowedMentions: Option.Option<EmulatedDiscordAllowedMentions>;
  readonly mentionIds: ReadonlyArray<string>;
  readonly flags: number;
  readonly reactions: ReadonlyArray<EmulatedDiscordReaction>;
  readonly referencedMessageId: Option.Option<string>;
}

export interface EmulatedDiscordWebhook {
  readonly id: string;
  readonly token: string;
  readonly channelId: string;
  readonly guildId: string;
  readonly name: string;
  readonly applicationId: string;
}

export interface EmulatedDiscordGrant {
  readonly code: string;
  readonly clientId: string;
  readonly userId: string;
  readonly redirectUri: string;
  readonly scope: string;
  readonly guildId: Option.Option<string>;
  readonly redeemed: boolean;
}

export interface EmulatedDiscordToken {
  readonly accessToken: string;
  readonly clientId: string;
  readonly userId: string;
  readonly scope: string;
  readonly revoked: boolean;
}

export interface EmulatedDiscordCommand {
  readonly id: string;
  readonly applicationId: string;
  readonly name: string;
  readonly definition: unknown;
}

export interface EmulatedDiscordInteraction {
  readonly id: string;
  readonly token: string;
  readonly channelId: string;
  readonly guildId: string;
}

export interface EmulatedDiscordInteractionResponse {
  readonly kind: "callback" | "edit";
  readonly interactionId: Option.Option<string>;
  readonly token: string;
  readonly body: unknown;
}

export type DiscordEmulatorAuthScheme = "Bot" | "Bearer" | "Basic" | "none";

export interface DiscordEmulatorAuth {
  readonly scheme: DiscordEmulatorAuthScheme;
  readonly credential: string;
}

export interface EmulatedDiscordUpload {
  readonly filename: string;
  readonly contentType: Option.Option<string>;
  readonly size: number;
}

export interface EmulatedDiscordRequestInit {
  readonly method?: string;
  readonly headers?: unknown;
  readonly body?: unknown;
}

export interface DiscordEmulatorTransport {
  readonly makeRequest: (url: string, init: EmulatedDiscordRequestInit) => Promise<ResponseLike>;
}

export interface EmulatedDiscordRequest {
  readonly method: string;
  readonly path: string;
  readonly query: Readonly<Record<string, string | undefined>>;
  readonly auth: DiscordEmulatorAuth;
  readonly body: unknown;
  readonly uploads: ReadonlyArray<EmulatedDiscordUpload>;
}

export interface DiscordEmulatorReply {
  readonly status: number;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface DiscordEmulatorFault {
  readonly status: number;
  readonly code?: number;
  readonly retryAfterSeconds?: number;
  readonly method?: string;
  readonly path?: RegExp;
  readonly times?: number;
}

export interface DiscordEmulatorDispatch {
  readonly type: string;
  readonly data: unknown;
}

export interface DiscordEmulatorState {
  readonly nowMs: number;
  readonly sequence: number;
  readonly gatewayUrl: Option.Option<string>;
  readonly users: ReadonlyArray<EmulatedDiscordUser>;
  readonly guilds: ReadonlyArray<EmulatedDiscordGuild>;
  readonly roles: ReadonlyArray<EmulatedDiscordRole>;
  readonly members: ReadonlyArray<EmulatedDiscordMember>;
  readonly channels: ReadonlyArray<EmulatedDiscordChannel>;
  readonly messages: ReadonlyArray<EmulatedDiscordMessage>;
  readonly webhooks: ReadonlyArray<EmulatedDiscordWebhook>;
  readonly grants: ReadonlyArray<EmulatedDiscordGrant>;
  readonly tokens: ReadonlyArray<EmulatedDiscordToken>;
  readonly commands: ReadonlyArray<EmulatedDiscordCommand>;
  readonly interactions: ReadonlyArray<EmulatedDiscordInteraction>;
  readonly interactionResponses: ReadonlyArray<EmulatedDiscordInteractionResponse>;
  readonly requests: ReadonlyArray<EmulatedDiscordRequest>;
  readonly faults: ReadonlyArray<DiscordEmulatorFault>;
}

export interface DiscordEmulatorTransition<A> {
  readonly state: DiscordEmulatorState;
  readonly value: A;
  readonly dispatches: ReadonlyArray<DiscordEmulatorDispatch>;
}

export type DiscordEmulatorOutcome<A> = Either.Either<
  DiscordEmulatorTransition<A>,
  DiscordEmulatorReply
>;

export type DiscordEmulatorStep<A> = (state: DiscordEmulatorState) => DiscordEmulatorTransition<A>;

export type DiscordEmulatorAttempt<A> = (state: DiscordEmulatorState) => DiscordEmulatorOutcome<A>;

export interface DiscordEmulatorStore {
  readonly commit: <A>(step: DiscordEmulatorStep<A>) => Effect.Effect<A>;
  readonly perform: <A>(attempt: DiscordEmulatorAttempt<A>) => Effect.Effect<A>;
  readonly read: <A>(select: (state: DiscordEmulatorState) => A) => Effect.Effect<A>;
}

export interface DiscordEmulatorRouteContext {
  readonly state: DiscordEmulatorState;
  readonly request: EmulatedDiscordRequest;
  readonly params: Readonly<Record<string, string>>;
}

export type DiscordEmulatorRouteHandler = (
  context: DiscordEmulatorRouteContext,
) => DiscordEmulatorOutcome<DiscordEmulatorReply>;

export interface DiscordEmulatorRoute {
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly path: string;
  readonly handle: DiscordEmulatorRouteHandler;
}

export interface DiscordEmulatorGatewaySink {
  readonly url: string;
  readonly dispatch: (dispatch: DiscordEmulatorDispatch) => Effect.Effect<void>;
}
