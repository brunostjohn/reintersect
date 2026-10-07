import type { HttpServerRequest } from "@effect/platform";
import type { Effect, Exit, Option } from "effect";
import type { SlackEventCallback } from "#schema/slackEvents";

export type SlackEmulatorPersonName = "ada" | "grace" | "linus";

export type SlackEmulatorChannelName = "launch" | "secret";

export interface SlackEmulatorPersonSeed {
  readonly realName: string;
  readonly email: string;
  readonly isAdmin: boolean;
}

export interface SlackEmulatorPerson extends SlackEmulatorPersonSeed {
  readonly name: SlackEmulatorPersonName;
  readonly id: string;
  readonly token: string;
}

export interface SlackEmulatorChannelSeed {
  readonly isPrivate: boolean;
}

export interface SlackEmulatorApp {
  readonly name: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly appId: string;
  readonly botId: string;
  readonly botUserId: string;
  readonly botName: string;
}

export interface EmulatedSlackReaction {
  readonly name: string;
  readonly users: ReadonlyArray<string>;
}

export interface EmulatedSlackMessage {
  readonly ts: string;
  readonly threadTs: Option.Option<string>;
  readonly user: string;
  readonly text: string;
  readonly subtype: Option.Option<string>;
  readonly blocks: ReadonlyArray<Readonly<Record<string, unknown>>>;
  readonly username: Option.Option<string>;
  readonly iconUrl: Option.Option<string>;
  readonly replyBroadcast: boolean;
  readonly unfurlLinks: Option.Option<boolean>;
  readonly unfurlMedia: Option.Option<boolean>;
  readonly edited: boolean;
  readonly reactions: ReadonlyArray<EmulatedSlackReaction>;
  readonly fileIds: ReadonlyArray<string>;
}

export type SlackJson =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<SlackJson>
  | SlackJsonObject;

export interface SlackJsonObject {
  readonly [key: string]: SlackJson;
}

export interface EmulatedSlackEvent {
  readonly payload: SlackJsonObject;
  readonly callback: Option.Option<SlackEventCallback>;
  readonly signatureVerified: boolean;
  readonly appIdAdded: boolean;
  readonly outcome: Option.Option<Exit.Exit<unknown, unknown>>;
}

export interface EmulatedSlackResponse {
  readonly id: string;
  readonly body: unknown;
}

export type SlackEventRelay = (request: Request) => Promise<Exit.Exit<unknown, unknown>>;

export type SlackEventHandler<A, E, R> = (
  request: HttpServerRequest.HttpServerRequest,
) => Effect.Effect<A, E, R>;

export interface SlackEmulatorAuthorizeOptions {
  readonly authorizeUrl: string;
  readonly person: SlackEmulatorPersonName;
}

export interface SlackEmulatorSignInOptions {
  readonly authorizeUrl: string;
  readonly userId: string;
}

export interface SlackEmulatorAuthorization {
  readonly code: string;
  readonly state: string;
  readonly redirectUri: string;
}

export interface SlackEmulatorPostOptions {
  readonly as: SlackEmulatorPersonName;
  readonly channel: string;
  readonly text: string;
  readonly threadTs?: string;
}

export interface SlackEmulatorMessageOptions {
  readonly as: SlackEmulatorPersonName;
  readonly channel: string;
  readonly ts: string;
}

export interface SlackEmulatorEditOptions extends SlackEmulatorMessageOptions {
  readonly text: string;
}

export interface SlackEmulatorReactOptions extends SlackEmulatorMessageOptions {
  readonly name: string;
}

export interface SlackEmulatorUploadOptions {
  readonly as: SlackEmulatorPersonName;
  readonly channel: string;
  readonly name: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly threadTs?: string;
}

export interface SlackEmulatorUpload {
  readonly fileId: string;
  readonly ts: string;
}
