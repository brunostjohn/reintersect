import type { Prisma } from "@reintersect/database";
import type { VoiceMemoAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { getVoiceMemoNodes, voiceMemoText } from "@reintersect/tiptap/isomorphic";
import { VoiceMemoSummarySchema } from "@reintersect/voice";
import { Array, Effect, HashMap, Option, pipe, Schema, String } from "effect";

export interface MemoHeadlineSource {
  readonly fileUploadId: string;
  readonly status: string;
  readonly summary: unknown;
}

export interface VoiceMemoHeadlineOptions {
  readonly attrs: VoiceMemoAttrs;
  readonly memo: Option.Option<MemoHeadlineSource>;
}

const readyHeadline = (memo: Option.Option<MemoHeadlineSource>) =>
  pipe(
    memo,
    Option.filter(({ status }) => status === "ready"),
    Option.flatMap(({ summary }) => Schema.decodeUnknownOption(VoiceMemoSummarySchema)(summary)),
    Option.map(({ headline }) => String.trim(headline)),
    Option.filter(String.isNonEmpty),
  );

export const voiceMemoHeadline = ({ attrs, memo }: VoiceMemoHeadlineOptions) =>
  Option.getOrElse(readyHeadline(memo), () => voiceMemoText(attrs));

export const voiceMemoStandIn = ({ attrs, memo }: VoiceMemoHeadlineOptions) =>
  Option.match(readyHeadline(memo), {
    onNone: () => voiceMemoText(attrs),
    onSome: (headline) => `${voiceMemoText(attrs)} · ${headline}`,
  });

interface DocumentMemosOptions {
  readonly where: Prisma.VoiceMemoWhereInput;
  readonly documents: ReadonlyArray<JSONContent | null | undefined>;
  readonly text: (options: VoiceMemoHeadlineOptions) => string;
}

const documentMemoTexts = Effect.fn("voiceMemos.documentMemoTexts")(function* ({
  where,
  documents,
  text,
}: DocumentMemosOptions) {
  const db = yield* PrismaService;

  const nodes = Array.dedupeWith(
    getVoiceMemoNodes(...documents),
    (left, right) => left.id === right.id,
  );

  if (!Array.isNonEmptyReadonlyArray(nodes)) return HashMap.empty<string, string>();

  const memos = yield* db.voiceMemo.findMany({
    where: { ...where, fileUploadId: { in: Array.map(nodes, ({ id }) => id) } },
    select: { fileUploadId: true, status: true, summary: true },
  });

  return HashMap.fromIterable(
    Array.map(
      nodes,
      (attrs) =>
        [
          attrs.id,
          text({
            attrs,
            memo: Array.findFirst(memos, ({ fileUploadId }) => fileUploadId === attrs.id),
          }),
        ] as const,
    ),
  );
});

export interface DocumentVoiceMemoHeadlinesOptions {
  readonly organizationId: string;
  readonly documents: ReadonlyArray<JSONContent | null | undefined>;
}

export const documentVoiceMemoHeadlines = ({
  organizationId,
  documents,
}: DocumentVoiceMemoHeadlinesOptions) =>
  documentMemoTexts({ where: { organizationId }, documents, text: voiceMemoHeadline });

export interface DocumentVoiceMemoStandInsOptions {
  readonly teamId: string | null;
  readonly documents: ReadonlyArray<JSONContent>;
}

export const documentVoiceMemoStandIns = ({
  teamId,
  documents,
}: DocumentVoiceMemoStandInsOptions) =>
  documentMemoTexts({ where: { teamId }, documents, text: voiceMemoStandIn });
