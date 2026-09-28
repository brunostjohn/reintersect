import type { SlackBookmark, SlackConversation, SlackTeamInfo, SlackUser } from "./types";
import { Array, Option, pipe, Schema } from "effect";

const OptionalString = Schema.optional(Schema.NullOr(Schema.String));

const OptionalFlag = Schema.optional(Schema.NullOr(Schema.Boolean));

const nonEmpty = (value: string | null | undefined) =>
  Option.fromNullable(value).pipe(Option.filter((present) => present.length > 0));

const flag = (value: boolean | null | undefined) => value ?? false;

const CursorPage = Schema.Struct({
  response_metadata: Schema.optional(Schema.NullOr(Schema.Struct({ next_cursor: OptionalString }))),
});

type CursorPage = Schema.Schema.Type<typeof CursorPage>;

export const nextCursor = (page: CursorPage) =>
  nonEmpty(page.response_metadata?.next_cursor ?? null);

const NamedTeam = Schema.Struct({ id: Schema.String, name: OptionalString });

export const OAuthAccessResponse = Schema.Struct({
  authed_user: Schema.Struct({
    id: Schema.String,
    access_token: Schema.Redacted(Schema.String),
    scope: OptionalString,
  }),
  team: Schema.optional(Schema.NullOr(NamedTeam)),
  enterprise: Schema.optional(Schema.NullOr(NamedTeam)),
  is_enterprise_install: OptionalFlag,
});

export const scopeList = (scope: string | null | undefined) =>
  pipe(
    (scope ?? "").split(","),
    Array.map((entry) => entry.trim()),
    Array.filter((entry) => entry.length > 0),
  );

export const TeamInfoResponse = Schema.Struct({
  team: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    domain: Schema.String,
    email_domain: OptionalString,
    icon: Schema.optional(
      Schema.NullOr(
        Schema.Struct({
          image_default: OptionalFlag,
          image_230: OptionalString,
          image_132: OptionalString,
          image_88: OptionalString,
        }),
      ),
    ),
  }),
});

export const toTeamInfo = ({ team }: Schema.Schema.Type<typeof TeamInfoResponse>) =>
  ({
    id: team.id,
    name: team.name,
    domain: team.domain,
    emailDomain: nonEmpty(team.email_domain),
    iconUrl: pipe(
      Option.fromNullable(team.icon),
      Option.filter((icon) => !flag(icon.image_default)),
      Option.flatMap((icon) =>
        Option.firstSomeOf([
          nonEmpty(icon.image_230),
          nonEmpty(icon.image_132),
          nonEmpty(icon.image_88),
        ]),
      ),
    ),
  }) satisfies SlackTeamInfo;

const TextValue = Schema.optional(Schema.NullOr(Schema.Struct({ value: OptionalString })));

const Conversation = Schema.Struct({
  id: Schema.String,
  name: OptionalString,
  is_private: OptionalFlag,
  is_archived: OptionalFlag,
  is_general: OptionalFlag,
  is_member: OptionalFlag,
  num_members: Schema.optional(Schema.NullOr(Schema.Number)),
  topic: TextValue,
  purpose: TextValue,
  created: Schema.optional(Schema.NullOr(Schema.Number)),
});

export const ConversationsListResponse = Schema.Struct({
  ...CursorPage.fields,
  channels: Schema.Array(Conversation),
});

export const toConversation = (channel: Schema.Schema.Type<typeof Conversation>) =>
  ({
    id: channel.id,
    name: channel.name ?? channel.id,
    isPrivate: flag(channel.is_private),
    isArchived: flag(channel.is_archived),
    isGeneral: flag(channel.is_general),
    isMember: flag(channel.is_member),
    memberCount: Option.fromNullable(channel.num_members),
    topic: channel.topic?.value ?? "",
    purpose: channel.purpose?.value ?? "",
    createdAt: pipe(
      Option.fromNullable(channel.created),
      Option.filter((seconds) => seconds > 0),
      Option.map((seconds) => new Date(seconds * 1000)),
    ),
  }) satisfies SlackConversation;

export const ConversationsMembersResponse = Schema.Struct({
  ...CursorPage.fields,
  members: Schema.Array(Schema.String),
});

const User = Schema.Struct({
  id: Schema.String,
  name: OptionalString,
  real_name: OptionalString,
  deleted: OptionalFlag,
  is_bot: OptionalFlag,
  is_admin: OptionalFlag,
  is_restricted: OptionalFlag,
  is_ultra_restricted: OptionalFlag,
  tz: OptionalString,
  profile: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        email: OptionalString,
        display_name: OptionalString,
        real_name: OptionalString,
        title: OptionalString,
        image_512: OptionalString,
        image_192: OptionalString,
        image_72: OptionalString,
      }),
    ),
  ),
});

export const UsersListResponse = Schema.Struct({
  ...CursorPage.fields,
  members: Schema.Array(User),
});

export const toUser = (user: Schema.Schema.Type<typeof User>) =>
  ({
    id: user.id,
    name: user.name ?? user.id,
    realName: user.real_name ?? user.profile?.real_name ?? "",
    displayName: user.profile?.display_name ?? "",
    title: user.profile?.title ?? "",
    email: nonEmpty(user.profile?.email),
    avatarUrl: Option.firstSomeOf([
      nonEmpty(user.profile?.image_512),
      nonEmpty(user.profile?.image_192),
      nonEmpty(user.profile?.image_72),
    ]),
    isBot: flag(user.is_bot),
    isDeleted: flag(user.deleted),
    isAdmin: flag(user.is_admin),
    isRestricted: flag(user.is_restricted),
    isUltraRestricted: flag(user.is_ultra_restricted),
    tz: nonEmpty(user.tz),
  }) satisfies SlackUser;

export const EmojiListResponse = Schema.Struct({
  emoji: Schema.Record({ key: Schema.String, value: Schema.String }),
});

const Bookmark = Schema.Struct({
  id: Schema.String,
  title: OptionalString,
  link: OptionalString,
  emoji: OptionalString,
  icon_url: OptionalString,
  type: OptionalString,
});

export const BookmarksListResponse = Schema.Struct({ bookmarks: Schema.Array(Bookmark) });

export const toBookmark = (bookmark: Schema.Schema.Type<typeof Bookmark>) =>
  ({
    id: bookmark.id,
    title: bookmark.title ?? "",
    link: nonEmpty(bookmark.link),
    emoji: nonEmpty(bookmark.emoji),
    iconUrl: nonEmpty(bookmark.icon_url),
    type: bookmark.type ?? "link",
  }) satisfies SlackBookmark;

export const PinsListResponse = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      message: Schema.optional(Schema.NullOr(Schema.Struct({ ts: Schema.String }))),
    }),
  ),
});

export const ChatPostMessageResponse = Schema.Struct({ ts: Schema.String });
