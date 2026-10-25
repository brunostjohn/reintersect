import type { Prisma } from "@reintersect/database";
import type { VoiceTranscriptLine } from "@reintersect/voice";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { probablyNamed } from "@reintersect/effect/calls";
import { getVoiceMemoNodes } from "@reintersect/tiptap/isomorphic";
import {
  isProbableResolution,
  renderVoiceMemoText,
  structuringText,
  VoiceMemoSummarySchema,
} from "@reintersect/voice";
import { Array, Effect, HashMap, Option, pipe, Schema, String } from "effect";
import { MEMO_SPEAKER_SELECT, memoSpeakerName } from "#voiceMemos/speakers";

export const VOICE_MEMO_TEXT_SELECT = {
  fileUploadId: true,
  durationMs: true,
  status: true,
  summary: true,
  segments: {
    orderBy: { seq: "asc" },
    select: {
      startMs: true,
      text: true,
      speaker: { select: MEMO_SPEAKER_SELECT },
    },
  },
} satisfies Prisma.VoiceMemoSelect;

export type VoiceMemoTextRow = Prisma.VoiceMemoGetPayload<{
  select: typeof VOICE_MEMO_TEXT_SELECT;
}>;

const voiceMemoLines = (row: VoiceMemoTextRow, markProbable: boolean) =>
  Array.map(row.segments, ({ startMs, text, speaker }): VoiceTranscriptLine => {
    const { name, external, named } = memoSpeakerName(speaker);
    const probable = markProbable && named && isProbableResolution(speaker.resolution);

    return { startMs, speakerName: probablyNamed(name, probable), external, text };
  });

const summaryLead = (row: VoiceMemoTextRow) => {
  const summary = Schema.decodeUnknownOption(VoiceMemoSummarySchema)(row.summary);

  return {
    headline: Option.getOrNull(Option.map(summary, ({ headline }) => headline)),
    gist: Option.getOrNull(Option.map(summary, ({ gist }) => gist)),
  };
};

const voiceMemoRenderText = (row: VoiceMemoTextRow) =>
  renderVoiceMemoText({
    ...summaryLead(row),
    assetId: row.fileUploadId,
    durationMs: row.durationMs,
    status: row.status,
    lines: voiceMemoLines(row, true),
  });

const voiceMemoStructuringText = (row: VoiceMemoTextRow) =>
  row.status === "ready"
    ? structuringText({ ...summaryLead(row), lines: voiceMemoLines(row, false) })
    : "";

export interface ContentVoiceMemoTextsOptions {
  readonly content: JSONContent;
  readonly memos: ReadonlyArray<VoiceMemoTextRow>;
}

export const contentVoiceMemoStructuringTexts = ({
  content,
  memos,
}: ContentVoiceMemoTextsOptions) =>
  pipe(
    getVoiceMemoNodes(content),
    Array.filterMap(({ id }) => Array.findFirst(memos, (memo) => memo.fileUploadId === id)),
    Array.map(voiceMemoStructuringText),
    Array.filter(String.isNonEmpty),
  );

export interface VoiceMemoTextsOptions {
  readonly organizationId: string;
  readonly fileUploadIds: ReadonlyArray<string>;
}

const loadVoiceMemoRows = Effect.fn("ai.voiceMemoTexts.load")(function* ({
  organizationId,
  fileUploadIds,
}: VoiceMemoTextsOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(fileUploadIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return Array.empty<VoiceMemoTextRow>();

  yield* Effect.annotateCurrentSpan({ "voice_memo.count": ids.length });

  return yield* db.voiceMemo.findMany({
    where: { organizationId, fileUploadId: { in: ids } },
    select: VOICE_MEMO_TEXT_SELECT,
  });
});

export const voiceMemoTextMap = (rows: ReadonlyArray<VoiceMemoTextRow>) =>
  HashMap.fromIterable(
    Array.map(rows, (row) => [row.fileUploadId, voiceMemoRenderText(row)] as const),
  );

export const voiceMemoStructuringMap = (rows: ReadonlyArray<VoiceMemoTextRow>) =>
  HashMap.fromIterable(
    Array.map(rows, (row) => [row.fileUploadId, voiceMemoStructuringText(row)] as const),
  );

export const voiceMemoTexts = Effect.fn("ai.voiceMemoTexts")(function* (
  options: VoiceMemoTextsOptions,
) {
  return voiceMemoTextMap(yield* loadVoiceMemoRows(options));
});

export interface DocumentVoiceMemoTextsOptions {
  readonly organizationId: string;
  readonly documents: ReadonlyArray<JSONContent | null | undefined>;
}

export const documentVoiceMemoTexts = ({
  organizationId,
  documents,
}: DocumentVoiceMemoTextsOptions) =>
  voiceMemoTexts({
    organizationId,
    fileUploadIds: Array.map(getVoiceMemoNodes(...documents), ({ id }) => id),
  });
