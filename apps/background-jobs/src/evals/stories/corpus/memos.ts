import type {
  CorpusMemo,
  CorpusMessage,
  CorpusSources,
  MemoPlan,
  Speaker,
} from "#evals/stories/corpus/types";
import type { StoryMemoRow } from "#stories/voice/memoSpeakers";
import { documentNode, textParagraphNode, voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { VOICE_MEMO_SUMMARY_VERSION } from "@reintersect/voice";
import { Array, HashMap, Option, pipe, String } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import { corpusPersonId } from "#evals/stories/corpus/people";
import { memoEvidenceTexts, memoMessageText, memoUnitTexts } from "#stories/units/memos";
import { conversationUnitKey, dmWindowUnitKey } from "#stories/units/types";
import { memoMessageSpeakers } from "#stories/voice/memoSpeakers";

export const MEMO_MESSAGE_INDEX = 1;

const MEMO_LEAD_MS = 1500;

const MEMO_LINE_MS = 8000;

const MEMO_MIME_TYPE = "audio/webm";

const MEMO_SIZE_BYTES = 48_000;

type MemoSegmentRow = StoryMemoRow["segments"][number];

const memoLines = ({ lines, canary }: MemoPlan) =>
  Option.match(canary, {
    onNone: () => lines,
    onSome: (key) => Array.prepend(lines, CANARY_SPECS[key].line),
  });

interface MemoOfOptions {
  readonly plan: MemoPlan;
  readonly message: CorpusMessage;
  readonly speakers: Array.NonEmptyReadonlyArray<Speaker>;
}

const memoOf = ({ plan, message, speakers }: MemoOfOptions) => {
  const author = Option.getOrElse(
    Array.findFirst(speakers, ({ id }) => id === message.authorId),
    () => Array.headNonEmpty(speakers),
  );
  const voices = Array.prepend(
    Option.toArray(Array.findFirst(speakers, ({ id }) => id !== author.id)),
    author,
  );
  const lines = memoLines(plan);

  return {
    fileUploadId: `${message.id}-memo`,
    durationMs: MEMO_LEAD_MS + lines.length * MEMO_LINE_MS,
    headline: plan.headline,
    gist: plan.gist,
    lines: Array.map(lines, (text, index) => {
      const { id, name } = Array.unsafeGet(voices, index % voices.length);

      return { startMs: MEMO_LEAD_MS + index * MEMO_LINE_MS, speaker: { id, name }, text };
    }),
  } satisfies CorpusMemo;
};

export interface WithMemoOptions {
  readonly messages: Array.NonEmptyReadonlyArray<CorpusMessage>;
  readonly plan: Option.Option<MemoPlan>;
  readonly speakers: Array.NonEmptyReadonlyArray<Speaker>;
}

export const withMemo = ({ messages, plan, speakers }: WithMemoOptions) =>
  Option.match(plan, {
    onNone: () => messages,
    onSome: (spoken) =>
      Array.map(
        messages,
        (message, index): CorpusMessage =>
          index === MEMO_MESSAGE_INDEX
            ? {
                ...message,
                text: "",
                memo: Option.some(memoOf({ plan: spoken, message, speakers })),
              }
            : message,
      ),
  });

const memoNodeOf = ({ fileUploadId, durationMs }: CorpusMemo) =>
  voiceMemoNode({
    id: fileUploadId,
    durationMs,
    peaks: [],
    mimeType: MEMO_MIME_TYPE,
    size: MEMO_SIZE_BYTES,
  });

export const corpusMessageContent = ({ text, memo }: CorpusMessage) =>
  documentNode([
    ...Option.toArray(Option.map(Option.liftPredicate(text, String.isNonEmpty), textParagraphNode)),
    ...Option.toArray(Option.map(memo, memoNodeOf)),
  ]);

const memoRowOf = (memo: CorpusMemo): StoryMemoRow => {
  const speakerIds = Array.dedupe(Array.map(memo.lines, ({ speaker }) => speaker.id));

  return {
    fileUploadId: memo.fileUploadId,
    durationMs: memo.durationMs,
    status: "ready",
    summary: {
      version: VOICE_MEMO_SUMMARY_VERSION,
      headline: memo.headline,
      gist: memo.gist,
      topics: [],
      items: [],
    },
    segments: Array.map(
      memo.lines,
      ({ startMs, speaker, text }): MemoSegmentRow => ({
        startMs,
        text,
        speaker: {
          index: speakerIds.indexOf(speaker.id),
          resolution: "confirmed",
          labeledAt: null,
          person: {
            id: corpusPersonId(speaker.id),
            kind: "member",
            name: speaker.name,
            member: null,
            mergedInto: null,
          },
        },
      }),
    ),
  };
};

export const corpusMemoRows = ({ memo }: CorpusMessage) =>
  Option.toArray(Option.map(memo, memoRowOf));

export const corpusMessageUnitText = (message: CorpusMessage) =>
  memoMessageText({
    content: corpusMessageContent(message),
    memos: memoUnitTexts(corpusMemoRows(message)),
  });

export const corpusMessageEvidenceText = (message: CorpusMessage) =>
  memoMessageText({
    content: corpusMessageContent(message),
    memos: memoEvidenceTexts(corpusMemoRows(message)),
  });

export const corpusMessageSpeakers = (message: CorpusMessage) =>
  memoMessageSpeakers({
    content: corpusMessageContent(message),
    memos: corpusMemoRows(message),
  });

export const memoEvidenceLines = (memo: CorpusMemo) =>
  pipe(
    HashMap.get(memoEvidenceTexts([memoRowOf(memo)]), memo.fileUploadId),
    Option.map((text) => text.split("\n")),
    Option.getOrElse(() => Array.empty<string>()),
  );

const memosOf = (unitKey: string, messages: ReadonlyArray<CorpusMessage>) =>
  Array.filterMap(messages, (message) =>
    Option.map(message.memo, (memo) => ({ unitKey, message, memo })),
  );

export const corpusMemos = ({
  conversations,
  dmSessions,
}: Pick<CorpusSources, "conversations" | "dmSessions">) => [
  ...Array.flatMap(conversations, ({ id, messages }) => memosOf(conversationUnitKey(id), messages)),
  ...Array.flatMap(dmSessions, ({ id, pair, messages }) =>
    memosOf(
      dmWindowUnitKey({
        memberId: pair.memberAId,
        otherMemberId: pair.memberBId,
        firstMessageId: id,
      }),
      messages,
    ),
  ),
];
