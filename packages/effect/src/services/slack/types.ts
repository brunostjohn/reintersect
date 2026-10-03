import type { Option, Redacted, Stream } from "effect";
import type { SlackApiError } from "#errors/slack";

export type SlackToken = Redacted.Redacted<string>;

export interface SlackUserGrant {
  readonly slackUserId: string;
  readonly accessToken: SlackToken;
  readonly scopes: ReadonlyArray<string>;
  readonly teamId: string;
  readonly teamName: string;
  readonly isEnterpriseInstall: boolean;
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
