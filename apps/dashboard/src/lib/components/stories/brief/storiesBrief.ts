import type { StoryBriefSection, StoryBriefSentence } from "@reintersect/effect/schema";
import type { StoryReferenceResult } from "@reintersect/zero";
import {
  STORY_BRIEF_MAX_STORIES,
  STORY_BRIEF_SECTIONS,
  StoryBriefSentencesSchema,
} from "@reintersect/effect/schema";
import { Array, Option, pipe, Schema } from "effect";

export const STORIES_BRIEF_MENTION_SLOTS = STORY_BRIEF_MAX_STORIES;

export const STORIES_BRIEF_MENTION_WAIT_MS = 1500;

type BriefStory = Pick<NonNullable<StoryReferenceResult>, "id" | "emoji" | "title" | "titleSource">;

export interface StoryMention {
  readonly id: string;
  readonly emoji: string | null;
  readonly title: string;
  readonly machine: boolean;
}

export interface StoriesBriefSectionView {
  readonly kind: StoryBriefSection;
  readonly sentences: Array.NonEmptyReadonlyArray<StoryBriefSentence>;
}

interface BriefRow {
  readonly status: string;
  readonly sentences: unknown;
}

const decodeSentences = Schema.decodeUnknownOption(StoryBriefSentencesSchema);

export const briefSentencesOf = (brief: BriefRow | null | undefined) =>
  pipe(
    Option.fromNullable(brief),
    Option.filter(({ status }) => status === "ready"),
    Option.flatMap(({ sentences }) => decodeSentences(sentences)),
    Option.map((sentences) => Array.filter(sentences, ({ text }) => text.trim().length > 0)),
    Option.getOrElse(() => []),
  );

export const briefStoryIds = (sentences: ReadonlyArray<StoryBriefSentence>) =>
  Array.take(
    Array.dedupe(Array.flatMap(sentences, ({ storyIds }) => storyIds)),
    STORIES_BRIEF_MENTION_SLOTS,
  );

export const storyMentionOf = ({ id, emoji, title, titleSource }: BriefStory) => ({
  id,
  emoji: emoji ?? null,
  title: title.trim(),
  machine: titleSource === "machine",
});

export const readableSentences = (
  sentences: ReadonlyArray<StoryBriefSentence>,
  mentions: ReadonlyMap<string, StoryMention>,
) =>
  Array.filter(sentences, ({ storyIds }) =>
    Array.every(storyIds, (storyId) => mentions.has(storyId)),
  );

export const briefSectionsOf = (sentences: ReadonlyArray<StoryBriefSentence>) =>
  Array.filterMap(STORY_BRIEF_SECTIONS, (kind) =>
    Array.match(
      Array.filter(sentences, ({ section }) => section === kind),
      {
        onEmpty: () => Option.none<StoriesBriefSectionView>(),
        onNonEmpty: (inSection) =>
          Option.some<StoriesBriefSectionView>({ kind, sentences: inSection }),
      },
    ),
  );

export const sentenceMentions = (
  sentence: StoryBriefSentence,
  mentions: ReadonlyMap<string, StoryMention>,
) =>
  Array.filterMap(Array.dedupe(sentence.storyIds), (storyId) =>
    Option.fromNullable(mentions.get(storyId)),
  );

export const briefSourceKey = ({ kind, id }: StoryBriefSentence["sources"][number]) =>
  `${kind}:${id}`;

export const briefSentenceSources = ({ sources, storyIds }: StoryBriefSentence) =>
  pipe(
    sources,
    Array.appendAll(Array.map(storyIds, (id) => ({ kind: "story" as const, id }))),
    Array.dedupeWith((left, right) => briefSourceKey(left) === briefSourceKey(right)),
  );
