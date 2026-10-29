import type { JSONContent } from "@tiptap/core";
import type { VoiceMemoTextRow } from "#ai/voiceMemoTexts";
import {
  getVoiceMemoNodes,
  plainTextFromContent,
  VOICE_MEMO,
} from "@reintersect/tiptap/isomorphic";
import { Array, HashMap, pipe, String } from "effect";
import { voiceMemoStructuringMap, voiceMemoTextMap } from "#ai/voiceMemoTexts";

export type StoryMemoTexts = HashMap.HashMap<string, string>;

export const NO_STORY_MEMOS: StoryMemoTexts = HashMap.empty();

const spokenMemos = (memos: ReadonlyArray<VoiceMemoTextRow>) =>
  Array.filter(
    memos,
    ({ status, segments }) => status === "ready" && Array.isNonEmptyReadonlyArray(segments),
  );

export const memoUnitTexts = (memos: ReadonlyArray<VoiceMemoTextRow>) =>
  voiceMemoStructuringMap(spokenMemos(memos));

export const memoEvidenceTexts = (memos: ReadonlyArray<VoiceMemoTextRow>) =>
  voiceMemoTextMap(spokenMemos(memos));

export interface MemoMessageTextOptions {
  readonly content: JSONContent | null | undefined;
  readonly memos: StoryMemoTexts;
}

export const memoMessageText = ({ content, memos }: MemoMessageTextOptions) =>
  pipe(
    [
      plainTextFromContent(content, { ignoreBlocks: [VOICE_MEMO] }),
      ...Array.filterMap(getVoiceMemoNodes(content), ({ id }) => HashMap.get(memos, id)),
    ],
    Array.filter(String.isNonEmpty),
    Array.join("\n"),
  );
