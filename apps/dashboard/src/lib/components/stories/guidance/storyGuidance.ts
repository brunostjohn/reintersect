import type { StoryGuidanceGroup, StoryGuidanceLine } from "./types";
import { STORY_UNGATED_KEY, StoryGateSchema } from "@reintersect/effect/schema";
import {
  STORY_GUIDANCE_FULL_MESSAGE,
  STORY_GUIDANCE_MAX_CHARS,
  STORY_GUIDANCE_MAX_LINES,
  STORY_GUIDANCE_TEXT_MAX_LENGTH,
} from "@reintersect/zero/mutations";
import { Array, Number, Option, Schema, String } from "effect";

export const STORY_GUIDANCE_COUNTER_FROM = 60;

interface StoryGuidanceEditLimitOptions {
  readonly group: Pick<StoryGuidanceGroup, "chars">;
  readonly text: string;
}

interface StoryGuidanceDraftOptions {
  readonly draft: string;
  readonly limit: number;
}

interface StoryGuidanceStatusOptions {
  readonly failed: boolean;
  readonly linesKnown: boolean;
  readonly namesKnown: boolean;
  readonly lineCount: number;
}

const StoryGuidanceFullSchema = Schema.Struct({
  type: Schema.Literal("app"),
  message: Schema.Literal(STORY_GUIDANCE_FULL_MESSAGE),
});

const gateOf = (key: string) =>
  key === STORY_UNGATED_KEY
    ? null
    : Option.getOrNull(Schema.decodeUnknownOption(StoryGateSchema)(key));

const roomFor = (chars: number) =>
  Number.clamp(STORY_GUIDANCE_MAX_CHARS - chars, {
    minimum: 0,
    maximum: STORY_GUIDANCE_TEXT_MAX_LENGTH,
  });

export const isStoryGuidanceFull = Schema.is(StoryGuidanceFullSchema);

export const storyGuidanceGroups = <Line extends StoryGuidanceLine>(lines: ReadonlyArray<Line>) =>
  Array.map(
    Array.dedupe([STORY_UNGATED_KEY, ...Array.map(lines, ({ gateKey }) => gateKey)]),
    (key) => {
      const grouped = Array.filter(lines, ({ gateKey }) => gateKey === key);

      return {
        key,
        gate: gateOf(key),
        lines: grouped,
        chars: Number.sumAll(Array.map(grouped, ({ text }) => text.length)),
      };
    },
  );

export const storyGuidanceAddable = ({ key, gate }: Pick<StoryGuidanceGroup, "key" | "gate">) =>
  key === STORY_UNGATED_KEY || gate !== null;

export const storyGuidanceAddLimit = ({
  lines,
  chars,
}: Pick<StoryGuidanceGroup, "lines" | "chars">) =>
  lines.length >= STORY_GUIDANCE_MAX_LINES ? 0 : roomFor(chars);

export const storyGuidanceEditLimit = ({ group, text }: StoryGuidanceEditLimitOptions) =>
  roomFor(group.chars - text.length);

export const storyGuidanceRemaining = ({ draft, limit }: StoryGuidanceDraftOptions) =>
  limit - String.trim(draft).length;

export const storyGuidanceSaveable = (options: StoryGuidanceDraftOptions) =>
  String.isNonEmpty(String.trim(options.draft)) && storyGuidanceRemaining(options) >= 0;

export const storyGuidanceCredit = ({
  authorKind,
  authorMemberId,
  editedByMemberId,
}: StoryGuidanceLine) => {
  const authorId = authorKind === "person" ? (authorMemberId ?? null) : null;
  const editorId = editedByMemberId ?? null;

  return { authorId, editorId: editorId === authorId ? null : editorId };
};

export const storyGuidanceMemberIds = (lines: ReadonlyArray<StoryGuidanceLine>) =>
  Array.dedupe(
    Array.filterMap(
      Array.flatMap(lines, (line) => {
        const { authorId, editorId } = storyGuidanceCredit(line);

        return [authorId, editorId];
      }),
      Option.fromNullable,
    ),
  );

export const storyGuidanceStatus = ({
  failed,
  linesKnown,
  namesKnown,
  lineCount,
}: StoryGuidanceStatusOptions) => {
  if (failed && lineCount === 0) return "error";
  if (!(linesKnown && namesKnown)) return "loading";
  if (lineCount === 0) return "empty";

  return "ready";
};
