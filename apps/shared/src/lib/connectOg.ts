import type { ConnectInviteClosedReason } from "@reintersect/effect/schema/connect";
import type { ConnectOgState } from "$lib/og/connectTypes";
import { m } from "@reintersect/copy/messages";
import {
  CONNECT_JOIN_PATH,
  CONNECT_REPLY_PARAM,
  type ConnectCallRecapPathOptions,
  type ConnectConversationPathOptions,
  type ConnectViewPathOptions,
  connectCallRecapPath,
  connectConversationPath,
  connectViewPath,
} from "@reintersect/effect/schema/permalinkUrls";
import { Array, Match, Option, Schema, String } from "effect";
import { connectStateCard } from "$lib/og/connectStateCard";

const OG_IMAGE_PATH = "/og.png"; // i18n-ignore: route segment

export const ConnectId = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,64}$/u));

export const ConnectKey = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,128}$/u));

export const ConnectItemId = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,256}$/u));

export const ConnectInviteToken = ConnectKey;

export const connectReplyParam = (searchParams: URLSearchParams) =>
  Option.filter(
    Option.fromNullable(searchParams.get(CONNECT_REPLY_PARAM)),
    Schema.is(ConnectItemId),
  );

export const connectCircleOgPath = (view: ConnectViewPathOptions) =>
  `${connectViewPath(view)}${OG_IMAGE_PATH}`;

export interface ConnectConversationOgPathOptions extends ConnectConversationPathOptions {
  readonly replyId: Option.Option<string>;
}

export const connectConversationOgPath = ({
  replyId,
  ...conversation
}: ConnectConversationOgPathOptions) => {
  const path = `${connectConversationPath(conversation)}${OG_IMAGE_PATH}`;

  return Option.match(replyId, {
    onNone: () => path,
    onSome: (id) => `${path}?${new URLSearchParams({ [CONNECT_REPLY_PARAM]: id })}`,
  });
};

export const connectCallOgPath = (path: ConnectCallRecapPathOptions) =>
  `${connectCallRecapPath(path)}${OG_IMAGE_PATH}`;

export const connectInviteOgPath = (token: string) =>
  `${CONNECT_JOIN_PATH}/${encodeURIComponent(token)}${OG_IMAGE_PATH}`;

export interface ConnectCircleName {
  readonly circleName: string;
  readonly circleEmoji?: string | null;
}

export interface ConnectCircleAltSource extends ConnectCircleName {
  readonly hostWorkspaceName: string;
}

export const connectCircleLabel = ({ circleName, circleEmoji }: ConnectCircleName) =>
  Array.join(Array.filter([circleEmoji?.trim() ?? "", circleName.trim()], String.isNonEmpty), " ");

export const connectCircleOgAlt = (circle: ConnectCircleAltSource) =>
  m.connect_og_circle_alt({
    circle: connectCircleLabel(circle),
    workspace: circle.hostWorkspaceName,
  });

export interface ConnectConversationOgAltOptions {
  readonly title: string;
  readonly circle: ConnectCircleName;
}

export const connectConversationOgAlt = ({ title, circle }: ConnectConversationOgAltOptions) =>
  m.connect_og_conversation_alt({ title, circle: connectCircleLabel(circle) });

export interface ConnectReplyOgAltOptions {
  readonly authorName: string;
  readonly title: string;
}

export const connectReplyOgAlt = ({ authorName, title }: ConnectReplyOgAltOptions) =>
  m.connect_og_reply_alt({ name: authorName, title });

export const connectInviteOgAlt = (invite: ConnectCircleAltSource) =>
  m.connect_og_invite_alt({
    workspace: invite.hostWorkspaceName,
    circle: connectCircleLabel(invite),
  });

export const connectInviteOgState = Match.type<ConnectInviteClosedReason | "unknown">().pipe(
  Match.withReturnType<ConnectOgState>(),
  Match.when("expired", () => "inviteExpired"),
  Match.when("consumed", () => "inviteConsumed"),
  Match.when("revoked", () => "inviteRevoked"),
  Match.when("unknown", () => "inviteUnknown"),
  Match.exhaustive,
);

export const connectStateOgAlt = (state: ConnectOgState) => connectStateCard(state).title;
