import type { UIMessage } from "ai";
import type {
  TranscriptItemDetailRow,
  TranscriptItemOutputRow,
  TranscriptItemRow,
  TranscriptSegmentRow,
} from "#agentTranscript/types";
import { Prisma } from "@reintersect/database/generatedClient";
import { isTextUIPart } from "ai";
import { Array, Either, Option, Order, pipe, Schema } from "effect";
import { restoredDetailPart } from "#agentTranscript/storedOutputs";

export {
  type InsertTranscriptRowsOptions,
  insertTranscriptRows,
  type TranscriptMessageDataOptions,
  toPrismaSegmentCreate,
  transcriptMessageData,
} from "#agentTranscript/prismaWrite";

export class AssistantTranscriptIncompleteError extends Schema.TaggedError<AssistantTranscriptIncompleteError>()(
  "AssistantTranscriptIncompleteError",
  { assistantMessageId: Schema.String, itemIds: Schema.Array(Schema.String) },
) {}

export const toPrismaSegmentUpdate = ({
  kind,
  complete,
  firstStepIndex,
  lastStepIndex,
  part,
  summary,
}: TranscriptSegmentRow) =>
  ({
    kind,
    complete,
    firstStepIndex,
    lastStepIndex,
    part: part ?? Prisma.DbNull,
    summary: summary ?? Prisma.DbNull,
  }) satisfies Prisma.MemberAgentConversationAssistantSegmentUncheckedUpdateInput;

export const toPrismaItemUpdate = ({
  segmentId,
  stepIndex,
  type,
  toolCallId,
  hidden,
  preview,
}: TranscriptItemRow) =>
  ({
    segmentId,
    stepIndex,
    type,
    toolCallId,
    hidden,
    preview,
  }) satisfies Prisma.MemberAgentConversationAssistantItemUncheckedUpdateInput;

export const toPrismaDetailUpdate = ({ part }: TranscriptItemDetailRow) =>
  ({ part }) satisfies Prisma.MemberAgentConversationAssistantItemDetailUncheckedUpdateInput;

export const toPrismaOutputUpsert = (row: TranscriptItemOutputRow) =>
  ({
    select: { itemId: true },
    where: { itemId: row.itemId },
    create: row,
    update: { output: row.output },
  }) satisfies Prisma.MemberAgentConversationAssistantItemOutputUpsertArgs;

export const assistantTranscriptInclude = {
  segments: { orderBy: { anchor: "asc" } },
  items: {
    orderBy: { partIndex: "asc" },
    include: { detail: true, output: { select: { output: true } } },
  },
} satisfies Prisma.MemberAgentConversationAssistantMessageInclude;

export const assistantTextInclude = {
  segments: { where: { kind: "text" }, orderBy: { anchor: "asc" } },
} satisfies Prisma.MemberAgentConversationAssistantMessageInclude;

export interface AssistantTranscriptMessageRow {
  id: string;
  message: UIMessage;
  segments: ReadonlyArray<Pick<TranscriptSegmentRow, "anchor" | "part">>;
  items: ReadonlyArray<
    Pick<TranscriptItemRow, "id" | "partIndex"> & {
      detail: Pick<TranscriptItemDetailRow, "part"> | null;
      output?: Pick<TranscriptItemOutputRow, "output"> | null;
    }
  >;
}

export const assembleAssistantMessageRow = (row: AssistantTranscriptMessageRow) => {
  const [missingItemIds, itemParts] = Array.partitionMap(
    row.items,
    ({ id, partIndex, detail, output }) =>
      Option.match(Option.fromNullable(detail), {
        onNone: () => Either.left(id),
        onSome: ({ part }) =>
          Either.right({
            partIndex,
            part: restoredDetailPart(
              part,
              Option.map(Option.fromNullable(output), (stored) => stored.output),
            ),
          }),
      }),
  );
  const segmentParts = Array.filterMap(row.segments, ({ anchor, part }) =>
    Option.map(Option.fromNullable(part), (closer) => ({ partIndex: anchor, part: closer })),
  );

  return pipe(
    Either.liftPredicate(
      missingItemIds,
      Array.isEmptyArray,
      (itemIds) => new AssistantTranscriptIncompleteError({ assistantMessageId: row.id, itemIds }),
    ),
    Either.map(() => ({
      ...row.message,
      parts: pipe(
        segmentParts,
        Array.appendAll(itemParts),
        Array.sort(
          Order.mapInput(Order.number, ({ partIndex }: { partIndex: number }) => partIndex),
        ),
        Array.map(({ part }) => part),
      ),
    })),
  );
};

export interface AssistantTextMessageRow {
  segments: ReadonlyArray<Pick<TranscriptSegmentRow, "part">>;
}

export const assistantTextParts = (row: AssistantTextMessageRow) =>
  Array.filterMap(row.segments, ({ part }) =>
    Option.filter(Option.fromNullable(part), isTextUIPart),
  );
