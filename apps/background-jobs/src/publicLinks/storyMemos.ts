import type { Prisma } from "@reintersect/database";
import type { PublicStoryMemo } from "@reintersect/effect/types";
import type { JSONContent } from "@tiptap/core";
import {
  getVoiceMemoNodes,
  VOICE_MEMO,
  voiceMemoAttrsOption,
} from "@reintersect/tiptap/isomorphic";
import { isProbableResolution } from "@reintersect/voice";
import { Array, HashMap, Option, pipe } from "effect";
import { MEMO_SPEAKER_SELECT, memoSpeakerName } from "#voiceMemos/speakers";

export const STORY_MEMO_FREEZE_SELECT = {
  fileUploadId: true,
  status: true,
  segments: {
    orderBy: { seq: "asc" },
    select: { text: true, speaker: { select: MEMO_SPEAKER_SELECT } },
  },
} satisfies Prisma.VoiceMemoSelect;

export type StoryMemoFreezeRow = Prisma.VoiceMemoGetPayload<{
  select: typeof STORY_MEMO_FREEZE_SELECT;
}>;

type SpokenMemos = HashMap.HashMap<string, PublicStoryMemo>;

const frozenMemo = ({ segments }: StoryMemoFreezeRow): PublicStoryMemo => ({
  lines: Array.map(segments, ({ text, speaker }) => {
    const { name, named } = memoSpeakerName(speaker);

    return { speaker: name, probable: named && isProbableResolution(speaker.resolution), text };
  }),
});

const spokenMemos = (memos: ReadonlyArray<StoryMemoFreezeRow>): SpokenMemos =>
  HashMap.fromIterable(
    Array.filterMap(memos, (row) =>
      pipe(
        Option.liftPredicate(
          row,
          ({ status, segments }) => status === "ready" && Array.isNonEmptyReadonlyArray(segments),
        ),
        Option.map((spoken) => [spoken.fileUploadId, frozenMemo(spoken)] as const),
      ),
    ),
  );

const isFrozenMemo = (node: JSONContent, spoken: SpokenMemos) =>
  node.type === VOICE_MEMO &&
  Option.exists(voiceMemoAttrsOption(node.attrs), ({ id }) => HashMap.has(spoken, id));

const withoutFrozenMemos = (node: JSONContent, spoken: SpokenMemos): JSONContent =>
  Option.match(Option.fromNullable(node.content), {
    onNone: () => node,
    onSome: (children) => ({
      ...node,
      content: Array.map(
        Array.filter(children, (child) => !isFrozenMemo(child, spoken)),
        (child) => withoutFrozenMemos(child, spoken),
      ),
    }),
  });

export interface FreezeStoryMemosOptions {
  readonly content: JSONContent;
  readonly memos: ReadonlyArray<StoryMemoFreezeRow>;
}

export const freezeStoryMemos = ({ content, memos }: FreezeStoryMemosOptions) => {
  const spoken = spokenMemos(memos);

  return {
    content: withoutFrozenMemos(content, spoken),
    memos: pipe(
      getVoiceMemoNodes(content),
      Array.dedupeWith((left, right) => left.id === right.id),
      Array.filterMap(({ id }) => HashMap.get(spoken, id)),
    ),
  };
};
