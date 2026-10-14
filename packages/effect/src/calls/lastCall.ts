import type { Prisma } from "@reintersect/database";
import type { Call } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export const LAST_CALL_SELECT = {
  id: true,
  title: true,
  endedAt: true,
  summary: true,
  timeZone: true,
  transcriptVersion: true,
  summaryTranscriptVersion: true,
  createdBy: { select: { timeZone: true } },
} as const satisfies Prisma.CallSelect;

type LastCallRow = Prisma.CallGetPayload<{ select: typeof LAST_CALL_SELECT }>;

export interface LastCall extends Omit<LastCallRow, "endedAt"> {
  readonly endedAt: Date;
}

export type LastCallAnchor = Pick<
  Call,
  "id" | "postId" | "startedAt" | "dmMemberAId" | "dmMemberBId"
>;

const sameScopeWhere = ({ postId, dmMemberAId, dmMemberBId }: LastCallAnchor) =>
  Option.match(Option.fromNullable(postId), {
    onSome: (circlePostId) => ({ postId: circlePostId }),
    onNone: () => ({ dmMemberAId, dmMemberBId }),
  });

const hasEnded = (row: LastCallRow): row is LastCall => row.endedAt !== null;

export const lastCallTimeZone = (call: Pick<LastCall, "timeZone" | "createdBy">) =>
  call.timeZone ?? call.createdBy.timeZone ?? undefined;

export const findLastCall = Effect.fn("calls.lastCall.find")(function* (call: LastCallAnchor) {
  const db = yield* PrismaService;

  const previous = yield* db.call.findFirst({
    where: {
      ...sameScopeWhere(call),
      id: { not: call.id },
      status: "ended",
      processingStatus: "ready",
      summaryAt: { not: null },
      endedAt: call.startedAt === null ? { not: null } : { lte: call.startedAt },
    },
    orderBy: [{ endedAt: "desc" }, { id: "desc" }],
    select: LAST_CALL_SELECT,
  });

  return Option.filter(Option.fromNullable(previous), hasEnded);
});
