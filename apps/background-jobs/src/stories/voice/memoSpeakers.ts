import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { StoryEvidenceSpeaker } from "./types.ts";
import { getVoiceMemoNodes } from "@reintersect/tiptap/isomorphic";
import { isProbableResolution } from "@reintersect/voice";
import { Array, DateTime, Option, pipe } from "effect";
import { VOICE_MEMO_TEXT_SELECT } from "#ai/voiceMemoTexts";
import { MEMO_SPEAKER_SELECT, memoSpeakerName, unnamedVoice } from "#voiceMemos/speakers";
import { distinctSpeakers } from "./speakers.ts";

const LABELED_MEMO_SPEAKER_SELECT = {
  ...MEMO_SPEAKER_SELECT,
  labeledAt: true,
} satisfies Prisma.VoiceMemoSpeakerSelect;

export const STORY_MEMO_SELECT = {
  ...VOICE_MEMO_TEXT_SELECT,
  segments: {
    ...VOICE_MEMO_TEXT_SELECT.segments,
    select: {
      ...VOICE_MEMO_TEXT_SELECT.segments.select,
      speaker: { select: LABELED_MEMO_SPEAKER_SELECT },
    },
  },
} satisfies Prisma.VoiceMemoSelect;

export type StoryMemoRow = Prisma.VoiceMemoGetPayload<{ select: typeof STORY_MEMO_SELECT }>;

type StoryMemoSpeakerRow = StoryMemoRow["segments"][number]["speaker"];

const memoEvidenceSpeaker = (row: StoryMemoSpeakerRow) =>
  pipe(
    Option.liftPredicate(memoSpeakerName(row), ({ named }) => named),
    Option.match({
      onNone: () =>
        ({
          name: unnamedVoice(row.index),
          personId: null,
          credit: "unknown",
          labeledAt: Option.none(),
        }) satisfies StoryEvidenceSpeaker,
      onSome: ({ name, personId }) =>
        ({
          name,
          personId,
          credit: isProbableResolution(row.resolution) ? "probable" : "named",
          labeledAt: Option.map(Option.fromNullable(row.labeledAt), DateTime.unsafeFromDate),
        }) satisfies StoryEvidenceSpeaker,
    }),
  );

export interface MemoMessageSpeakersOptions {
  readonly content: JSONContent | null | undefined;
  readonly memos: ReadonlyArray<StoryMemoRow>;
}

export const memoMessageSpeakers = ({ content, memos }: MemoMessageSpeakersOptions) =>
  pipe(
    getVoiceMemoNodes(content),
    Array.filterMap(({ id }) =>
      Array.findFirst(
        memos,
        ({ fileUploadId, status }) => fileUploadId === id && status === "ready",
      ),
    ),
    Array.flatMap(({ segments }) =>
      Array.map(segments, ({ speaker }) => memoEvidenceSpeaker(speaker)),
    ),
    distinctSpeakers,
  );
