import type { Option, Redacted, Stream } from "effect";
import type { SlackApiError } from "#errors/slack";

export type SlackToken = Redacted.Redacted<string>;

export interface SlackImportBotGrant {
  readonly accessToken: SlackToken;
  readonly botUserId: string;
  readonly scopes: ReadonlyArray<string>;
}

export interface SlackUserGrant {
  readonly sourceUserId: string;
  readonly accessToken: SlackToken;
  readonly scopes: ReadonlyArray<string>;
  readonly teamId: string;
  readonly teamName: string;
  readonly isEnterpriseInstall: boolean;
  readonly bot: Option.Option<SlackImportBotGrant>;
}

export interface SlackTeamInfo {
  readonly id: string;
  readonly name: string;
  readonly domain: string;
  readonly emailDomain: Option.Option<string>;
  readonly iconUrl: Option.Option<string>;
}

export interface SlackConversation {
  readonly id: string;
  readonly name: string;
  readonly isPrivate: boolean;
  readonly isArchived: boolean;
  readonly isGeneral: boolean;
  readonly isMember: boolean;
  readonly memberCount: Option.Option<number>;
  readonly topic: string;
  readonly purpose: string;
  readonly createdAt: Option.Option<Date>;
  readonly sharedTeamIds: ReadonlyArray<string>;
  readonly postingRestricted?: boolean;
}

export interface SlackUser {
  readonly id: string;
  readonly name: string;
  readonly realName: string;
  readonly displayName: string;
  readonly title: string;
  readonly email: Option.Option<string>;
  readonly avatarUrl: Option.Option<string>;
  readonly isBot: boolean;
  readonly isDeleted: boolean;
  readonly isAdmin: boolean;
  readonly isRestricted: boolean;
  readonly isUltraRestricted: boolean;
  readonly tz: Option.Option<string>;
}

export interface SlackBookmark {
  readonly id: string;
  readonly title: string;
  readonly link: Option.Option<string>;
  readonly emoji: Option.Option<string>;
  readonly iconUrl: Option.Option<string>;
  readonly type: string;
}

export interface SlackAuthorizeUrlOptions {
  readonly state: string;
  readonly redirectUri: string;
}

export interface SlackExchangeCodeOptions {
  readonly code: string;
  readonly redirectUri: string;
}

export interface SlackChannelOptions {
  readonly token: SlackToken;
  readonly channelId: string;
}

export interface SlackPostMessageOptions extends SlackChannelOptions {
  readonly text: string;
}

export type SlackSearchSort = "score" | "timestamp";

export type SlackSortDirection = "asc" | "desc";

export interface SlackSearchMessagesOptions {
  readonly token: SlackToken;
  readonly query: string;
  readonly count: number;
  readonly sort: SlackSearchSort;
  readonly sortDir: SlackSortDirection;
  readonly cursor: Option.Option<string>;
}

export interface SlackSearchMatch {
  readonly ts: string;
  readonly channelId: Option.Option<string>;
  readonly userId: Option.Option<string>;
  readonly username: Option.Option<string>;
  readonly botId: Option.Option<string>;
  readonly subtype: Option.Option<string>;
}

export interface SlackMessageSearch {
  readonly total: number;
  readonly newestTs: Option.Option<string>;
  readonly matches: ReadonlyArray<SlackSearchMatch>;
  readonly nextCursor: Option.Option<string>;
}

export interface SlackDownloadPrivateFileOptions {
  readonly token: SlackToken;
  readonly url: string;
  readonly maxBytes: number;
}

export interface SlackPrivateFile {
  readonly contentType: string;
  readonly contentLength: Option.Option<number>;
  readonly body: Stream.Stream<Uint8Array, SlackApiError>;
}

export interface SlackDownloadImageOptions {
  readonly url: string;
  readonly maxBytes: number;
}

export interface SlackImage {
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

export interface SlackBotGrant {
  readonly accessToken: SlackToken;
  readonly botUserId: string;
  readonly appId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly enterpriseId: Option.Option<string>;
  readonly scopes: ReadonlyArray<string>;
  readonly installedBySlackUserId: string;
}

export interface SlackBlock {
  readonly type: string;
  readonly [field: string]: unknown;
}

export interface SlackBotMessageOptions extends SlackChannelOptions {
  readonly text: string;
  readonly blocks?: ReadonlyArray<SlackBlock>;
  readonly threadTs?: string;
  readonly username?: string;
  readonly iconUrl?: string;
  readonly unfurl?: boolean;
}

export interface SlackPostedMessage {
  readonly ts: string;
  readonly channel: string;
}

export interface SlackMessageRefOptions extends SlackChannelOptions {
  readonly ts: string;
}

export interface SlackUpdateMessageOptions extends SlackMessageRefOptions {
  readonly text: string;
  readonly blocks?: ReadonlyArray<SlackBlock>;
}

export interface SlackReactionOptions extends SlackMessageRefOptions {
  readonly name: string;
}

export interface SlackMessageReaction {
  readonly name: string;
  readonly users: ReadonlyArray<string>;
  readonly count: number;
}

export interface SlackJoinedConversation {
  readonly channelId: string;
  readonly name: string;
  readonly isPrivate: boolean;
}

export interface SlackConversationInfo {
  readonly id: string;
  readonly name: string;
  readonly isPrivate: boolean;
  readonly isArchived: boolean;
  readonly isExtShared: boolean;
  readonly isMember: boolean;
  readonly teamId: Option.Option<string>;
}

export interface SlackUserInfoOptions {
  readonly token: SlackToken;
  readonly userId: string;
}

export interface SlackBotUser {
  readonly id: string;
  readonly teamId: string;
  readonly name: string;
  readonly realName: string;
  readonly displayName: string;
  readonly avatarUrl: Option.Option<string>;
  readonly email: Option.Option<string>;
  readonly isBot: boolean;
  readonly isDeleted: boolean;
  readonly isStranger: boolean;
  readonly isAdmin: boolean;
  readonly isOwner: boolean;
  readonly isPrimaryOwner: boolean;
}

export interface SlackUserGroup {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
}

export interface SlackResponseMessage {
  readonly text: string;
  readonly blocks: ReadonlyArray<SlackBlock>;
  readonly replaceOriginal: boolean;
}

export interface SlackRespondOptions {
  readonly responseUrl: string;
  readonly message: SlackResponseMessage;
}

export interface SlackFileInfoOptions {
  readonly token: SlackToken;
  readonly fileId: string;
}

export interface SlackFileInfo {
  readonly id: string;
  readonly name: string;
  readonly mimetype: string;
  readonly size: number;
  readonly urlPrivateDownload: Option.Option<string>;
  readonly isExternal: boolean;
  readonly mode: Option.Option<string>;
}

export type SlackDeliveryFailure =
  | { readonly kind: "rateLimited"; readonly retryAfterMs: number }
  | { readonly kind: "peerTerminal"; readonly code: string }
  | { readonly kind: "rowTerminal"; readonly code: string }
  | { readonly kind: "retryable"; readonly code: string };
