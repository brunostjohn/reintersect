import { Option, Schema } from "effect";

export const TEAM_BOOKMARK_LIMIT = 50;
export const TEAM_BOOKMARK_NAME_MAX_LENGTH = 120;
export const TEAM_BOOKMARK_HREF_MAX_LENGTH = 2048;
export const TEAM_BOOKMARK_EMOJI_MAX_LENGTH = 80;

const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;

const parseUrl = Option.liftThrowable((href: string) => new URL(href));

export const TeamBookmarkKindSchema = Schema.Literal("link", "folder").annotations({
  identifier: "TeamBookmarkKind",
});

export type TeamBookmarkKind = typeof TeamBookmarkKindSchema.Type;

export const TeamBookmarkNameSchema = Schema.Trim.pipe(
  Schema.minLength(1),
  Schema.maxLength(TEAM_BOOKMARK_NAME_MAX_LENGTH),
  Schema.pattern(/^[^\r\n]+$/),
  Schema.annotations({
    identifier: "TeamBookmarkName",
    description: "One line naming a circle bookmark or bookmark folder, at most 120 characters.",
  }),
);

export type TeamBookmarkName = typeof TeamBookmarkNameSchema.Type;

export const TeamBookmarkHrefSchema = Schema.Trim.pipe(
  Schema.maxLength(TEAM_BOOKMARK_HREF_MAX_LENGTH),
  Schema.pattern(/^https?:\/\/\S+$/i),
  Schema.filter((href) => Option.isSome(parseUrl(href)), {
    message: () => "Enter a full web address",
  }),
  Schema.annotations({
    identifier: "TeamBookmarkHref",
    description:
      "An absolute http or https address for a circle bookmark, at most 2048 characters.",
  }),
);

export type TeamBookmarkHref = typeof TeamBookmarkHrefSchema.Type;

export const TeamBookmarkEmojiSchema = Schema.NullOr(
  Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(TEAM_BOOKMARK_EMOJI_MAX_LENGTH)),
).annotations({
  identifier: "TeamBookmarkEmoji",
  description:
    "A reaction key for the bookmark icon: a Unicode emoji or custom:<customEmojiId>, or null to show the favicon.",
});

export const normalizeBookmarkHref = (raw: string) => {
  const trimmed = raw.trim();

  return URL_SCHEME_PATTERN.test(trimmed) ? trimmed : `https://${trimmed}`;
};

export const bookmarkHostname = Option.liftThrowable((href: string) => new URL(href).hostname);
