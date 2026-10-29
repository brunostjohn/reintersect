import { m } from "@reintersect/copy/messages";
import { blobatarAvatarUri, blobatarPalette } from "@reintersect/ui/blobatarPalette";
import { Match, Option, pipe, Schema } from "effect";
import { reintersectMarkElement } from "./storyCaretMark";

export const STORY_CARET_CLASS = "story-caret";

export const STORY_CARET_LABEL_CLASS = "story-caret-label";

export const STORY_CARET_AVATAR_CLASS = "story-caret-avatar";

export const STORY_CARET_MARK_CLASS = "story-caret-mark";

export const STORY_CARET_NAME_CLASS = "story-caret-name";

export const STORY_CARET_SELECTION_CLASS = "story-caret-selection";

const STORY_CARET_SHIMMER_MS = 2000;

const WORD_JOINER = "⁠";

const ROOT_RELATIVE_URL = /^\/(?![/\\])/u;

const MemberCaretUserSchema = Schema.Struct({
  kind: Schema.Literal("member"),
  memberId: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  avatarUrl: Schema.optionalWith(Schema.NullOr(Schema.String), { default: () => null }),
});

const AgentCaretUserSchema = Schema.Struct({
  kind: Schema.Literal("agent"),
  writing: Schema.optionalWith(Schema.Boolean, { default: () => false }),
});

export const StoryCaretUserSchema = Schema.Union(MemberCaretUserSchema, AgentCaretUserSchema);

export type StoryCaretUser = typeof StoryCaretUserSchema.Type;

type MemberCaretUser = typeof MemberCaretUserSchema.Type;

type DecodedCaretUser = Option.Option<StoryCaretUser>;

const decodeCaretUser = Schema.decodeUnknownOption(StoryCaretUserSchema);

const parseUrl = Option.liftThrowable((value: string) => new URL(value));

const isTrustedAvatarUrl = (value: string) =>
  ROOT_RELATIVE_URL.test(value) ||
  Option.exists(parseUrl(value), ({ protocol }) => protocol === "https:");

export const storyCaretColor = (memberId: string) => blobatarPalette(memberId).head;

const memberOf = (user: DecodedCaretUser) =>
  Option.filter(user, (each): each is MemberCaretUser => each.kind === "member");

const caretTone = (user: DecodedCaretUser) =>
  Option.match(user, { onNone: () => "unknown" as const, onSome: ({ kind }) => kind });

const caretColor = (user: DecodedCaretUser) =>
  Option.getOrNull(Option.map(memberOf(user), ({ memberId }) => storyCaretColor(memberId)));

const caretWriting = (user: DecodedCaretUser) =>
  Option.exists(user, (each) => each.kind === "agent" && each.writing);

const caretPart = (className: string, text: string) => {
  const part = document.createElement("span");

  part.className = className;
  part.textContent = text;

  return part;
};

const memberAvatar = ({ memberId, avatarUrl }: MemberCaretUser) => {
  const avatar = document.createElement("img");
  const fallback = blobatarAvatarUri(memberId);
  const source = pipe(
    Option.fromNullable(avatarUrl),
    Option.filter(isTrustedAvatarUrl),
    Option.getOrElse(() => fallback),
  );

  avatar.className = STORY_CARET_AVATAR_CLASS;
  avatar.alt = "";
  avatar.draggable = false;
  avatar.setAttribute("decoding", "async");
  avatar.setAttribute("referrerpolicy", "no-referrer");
  avatar.setAttribute("src", source);
  avatar.addEventListener("error", () => avatar.setAttribute("src", fallback), { once: true });

  return avatar;
};

const caretLabel = (parts: ReadonlyArray<Element>) => {
  const label = document.createElement("span");

  label.className = STORY_CARET_LABEL_CLASS;
  label.append(...parts);

  return label;
};

const labelFor = Match.type<StoryCaretUser>().pipe(
  Match.discriminatorsExhaustive("kind")({
    member: (user) =>
      caretLabel([memberAvatar(user), caretPart(STORY_CARET_NAME_CLASS, user.name)]),
    agent: () =>
      caretLabel([
        reintersectMarkElement(STORY_CARET_MARK_CLASS),
        caretPart(STORY_CARET_NAME_CLASS, m.editor_stories_caret_agent()),
      ]),
  }),
);

export const renderStoryCaret = (user: unknown) => {
  const decoded = decodeCaretUser(user);
  const color = caretColor(decoded);
  const caret = document.createElement("span");

  caret.className = STORY_CARET_CLASS;
  caret.dataset.storyCaret = caretTone(decoded);
  caret.setAttribute("aria-hidden", "true");
  caret.setAttribute("data-rei-copy-ignore", "");
  caret.setAttribute("data-anchor-skip", "");

  if (color !== null) caret.style.setProperty("--story-caret-color", color);
  if (caretWriting(decoded)) {
    caret.dataset.storyCaretWriting = "";
    caret.style.setProperty(
      "--story-caret-shimmer-delay",
      `${-(performance.now() % STORY_CARET_SHIMMER_MS)}ms`,
    );
  }

  caret.append(WORD_JOINER, ...Option.toArray(Option.map(decoded, labelFor)), WORD_JOINER);

  return caret;
};

export const renderStorySelection = (user: unknown) => {
  const decoded = decodeCaretUser(user);
  const color = caretColor(decoded);

  return {
    class: STORY_CARET_SELECTION_CLASS,
    "data-story-caret": caretTone(decoded),
    ...(color === null ? {} : { style: `--story-caret-color: ${color}` }),
  };
};
