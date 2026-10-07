import type { TranscriptRowsOptions } from "#agentTranscript/rows";
import type { TranscriptRows, TranscriptSegmentRow } from "#agentTranscript/types";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Option, pipe, Schema } from "effect";
import { storedItemDetail } from "#agentTranscript/storedOutputs";

const FinishedMetadata = Schema.Struct({
  timing: Schema.Struct({ finishedAt: Schema.Number }),
});

export const toPrismaSegmentCreate = (row: TranscriptSegmentRow) =>
  ({
    ...row,
    part: row.part ?? Prisma.DbNull,
    summary: row.summary ?? Prisma.DbNull,
  }) satisfies Prisma.MemberAgentConversationAssistantSegmentCreateManyInput;

export interface TranscriptMessageDataOptions {
  message: TranscriptRowsOptions["message"];
  rows: TranscriptRows;
  seededAt: Date;
}

export const transcriptMessageData = ({
  message,
  rows,
  seededAt,
}: TranscriptMessageDataOptions) => ({
  message: {
    id: message.id,
    role: "assistant" as const,
    ...(message.metadata === undefined ? {} : { metadata: message.metadata }),
    parts: [],
  },
  ...rows.message,
  completedAt: pipe(
    Schema.decodeUnknownOption(FinishedMetadata)(message.metadata),
    Option.match({
      onNone: () => seededAt,
      onSome: ({ timing }) => new Date(timing.finishedAt),
    }),
  ),
});

export interface InsertTranscriptRowsOptions {
  tx: Prisma.TransactionClient;
  rows: ReadonlyArray<TranscriptRows>;
}

export const insertTranscriptRows = async ({ tx, rows }: InsertTranscriptRowsOptions) => {
  const stored = Array.map(
    Array.flatMap(rows, ({ details }) => details),
    storedItemDetail,
  );

  await tx.memberAgentConversationAssistantSegment.createMany({
    data: Array.flatMap(rows, ({ segments }) => Array.map(segments, toPrismaSegmentCreate)),
  });
  await tx.memberAgentConversationEvent.createMany({
    data: Array.flatMap(rows, ({ events }) => events),
  });
  await tx.memberAgentConversationAssistantItem.createMany({
    data: Array.flatMap(rows, ({ items }) => items),
  });
  await tx.memberAgentConversationAssistantItemDetail.createMany({
    data: Array.map(stored, ({ detail }) => detail),
  });
  await tx.memberAgentConversationAssistantItemOutput.createMany({
    data: Array.getSomes(Array.map(stored, ({ output }) => output)),
  });
};
