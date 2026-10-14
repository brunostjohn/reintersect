import type {
  ChannelKindDecided,
  ChannelKindInput,
  ChannelKindSource,
  ChannelKindVerdict,
  ChannelShape,
  ImportedCircleKind,
} from "./types.ts";
import { Array, HashSet, Match, Option, pipe } from "effect";
import {
  CHAT_MAX_TOP_AUTHORS_SHARE,
  CHAT_MIN_EXCHANGE_SHARE,
  CHAT_MIN_TOP_LEVEL_AUTHORS,
  NAME_MAX_TOP_LEVEL_AUTHORS,
  POSTS_AUDIENCE_PER_POSTER,
  POSTS_MAX_EXCHANGE_SHARE,
  POSTS_MIN_AUDIENCE,
  POSTS_REPLY_ONLY_SHARE,
  POSTS_TOP_AUTHORS_SHARE,
  SHAPE_MIN_TOP_LEVEL_MESSAGES,
  SHAPE_TOP_AUTHORS,
} from "./constants.ts";

const POSTS_PROVIDER_KINDS = HashSet.make("forum", "media", "announcement");

const CHAT_PROVIDER_KINDS = HashSet.make("voice", "stage", "privateThread");

const ANNOUNCEMENT_WORDS = HashSet.make(
  "announce",
  "announcement",
  "announcements",
  "news",
  "newsletter",
  "changelog",
  "releases",
  "bulletin",
  "broadcast",
);

const ANNOUNCEMENT_PAIRS = HashSet.make("release notes", "status updates", "product updates");

const TRAILING_ANNOUNCEMENT_WORDS = HashSet.make("updates");

const NAME_BOUNDARY = /[-_.\s]+/u;

const decided = (kind: ImportedCircleKind, source: ChannelKindSource): ChannelKindDecided => ({
  _tag: "Decided",
  kind,
  source,
});

const nameWords = (name: string) =>
  pipe(
    name.toLowerCase().replace(/^#+/u, "").split(NAME_BOUNDARY),
    Array.filter((word) => word.length > 0),
  );

export const hasAnnouncementName = (name: string) => {
  const words = nameWords(name);
  const pairs = Array.zipWith(words, Array.drop(words, 1), (left, right) => `${left} ${right}`);

  return (
    Array.some(words, (word) => HashSet.has(ANNOUNCEMENT_WORDS, word)) ||
    Array.some(pairs, (pair) => HashSet.has(ANNOUNCEMENT_PAIRS, pair)) ||
    Option.exists(Array.last(words), (word) => HashSet.has(TRAILING_ANNOUNCEMENT_WORDS, word))
  );
};

type ShapeVerdict = "posts" | "chat" | "unclear";

interface ReadShapeOptions {
  readonly shape: ChannelShape;
  readonly memberCount: number | null;
}

export const readShape = ({ shape, memberCount }: ReadShapeOptions): ShapeVerdict => {
  if (shape.topLevelMessages < SHAPE_MIN_TOP_LEVEL_MESSAGES) return "unclear";

  const posters = Math.min(SHAPE_TOP_AUTHORS, shape.topLevelAuthors);
  const others = shape.people - posters;
  const audience = Math.max(memberCount ?? 0, shape.people);
  const fewPosters = shape.topAuthorsShare >= POSTS_TOP_AUTHORS_SHARE;
  const othersOnlyReply = others <= 0 || shape.replyOnlyPeople / others >= POSTS_REPLY_ONLY_SHARE;
  const wideAudience =
    audience >= Math.max(POSTS_MIN_AUDIENCE, posters * POSTS_AUDIENCE_PER_POSTER);
  const manyVoices =
    shape.topLevelAuthors >= CHAT_MIN_TOP_LEVEL_AUTHORS &&
    shape.topAuthorsShare < CHAT_MAX_TOP_AUTHORS_SHARE;

  if (shape.exchangeShare >= CHAT_MIN_EXCHANGE_SHARE || manyVoices) return "chat";

  return fewPosters &&
    othersOnlyReply &&
    wideAudience &&
    shape.exchangeShare <= POSTS_MAX_EXCHANGE_SHARE
    ? "posts"
    : "unclear";
};

const nameDecides = (shape: ChannelShape | null) =>
  Option.match(Option.fromNullable(shape), {
    onNone: () => true,
    onSome: ({ topLevelAuthors }) => topLevelAuthors <= NAME_MAX_TOP_LEVEL_AUTHORS,
  });

const hasEnoughToAsk = ({ topLevelMessages }: ChannelShape) =>
  topLevelMessages >= SHAPE_MIN_TOP_LEVEL_MESSAGES;

export const decideChannelKind = (input: ChannelKindInput): ChannelKindVerdict => {
  if (HashSet.has(POSTS_PROVIDER_KINDS, input.providerKind)) return decided("posts", "provider");
  if (HashSet.has(CHAT_PROVIDER_KINDS, input.providerKind)) return decided("chat", "provider");
  if (input.postingRestricted === true) return decided("posts", "metadata");

  const shape = Option.fromNullable(input.shape);
  const shapeVerdict = Option.match(shape, {
    onNone: (): ShapeVerdict => "unclear",
    onSome: (known) => readShape({ shape: known, memberCount: input.memberCount }),
  });
  const nameHint = hasAnnouncementName(input.name);

  return Match.value(shapeVerdict).pipe(
    Match.when("posts", () => decided("posts", "shape")),
    Match.when("chat", () => decided("chat", "shape")),
    Match.when("unclear", (): ChannelKindVerdict => {
      if (nameHint && nameDecides(input.shape)) return decided("posts", "name");
      if (nameHint || Option.exists(shape, hasEnoughToAsk)) return { _tag: "Undecided", nameHint };

      return decided("chat", "fallback");
    }),
    Match.exhaustive,
  );
};

export const resolveChannelKind = (
  verdict: ChannelKindVerdict,
  answer: Option.Option<ImportedCircleKind>,
): ChannelKindDecided =>
  verdict._tag === "Decided"
    ? verdict
    : Option.match(answer, {
        onNone: () => decided("chat", "fallback"),
        onSome: (kind) => decided(kind, "model"),
      });
