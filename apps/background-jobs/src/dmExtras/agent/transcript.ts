import type { Prisma } from "@reintersect/database";
import type { TurnUser } from "#ai/agentTurnContext";
import type { Audience } from "#ai/tools/audience";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  AGENT_MESSAGE_DIRECT_SELECT,
  directMessageInput,
  loadAgentMessages,
} from "#ai/agentMessages/index";
import { pairMessageWhere } from "#ai/tools/audience";
import { surfacedLines } from "#ai/tools/surfacedNotes";

const TRANSCRIPT_KINDS = ["message", "agent", "call", "system", "moveLink"] as const;

type TranscriptRow = Prisma.MemberChatMessageGetPayload<{
  select: typeof AGENT_MESSAGE_DIRECT_SELECT;
}>;

export interface DmAgentTranscriptEntry {
  readonly id: string;
  readonly author: string;
  readonly createdAt: Date;
  readonly header: string;
  readonly text: string;
  readonly reactionsLine: Option.Option<string>;
  readonly notes: ReadonlyArray<string>;
  readonly fromReintersect: boolean;
}

export interface DmTranscriptConversation {
  readonly memberIds: readonly [string, string];
  readonly organizationId: string;
}

export interface DmTranscriptReader {
  readonly audience: Audience;
  readonly viewer: TurnUser;
}

export type DmTranscriptAnchor = Pick<DmAgentTranscriptEntry, "id" | "createdAt">;

export type DmTranscriptSide = "before" | "after";

export const transcriptWhere = ({ memberIds, organizationId }: DmTranscriptConversation) =>
  ({
    kind: { in: [...TRANSCRIPT_KINDS] },
    fromMember: { organizationId },
    ...pairMessageWhere({ memberIds }),
  }) satisfies Prisma.MemberChatMessageWhereInput;

interface TranscriptEntriesOptions {
  readonly rows: ReadonlyArray<TranscriptRow>;
  readonly reader: DmTranscriptReader;
}

const transcriptEntries = Effect.fn("dmExtras.agent.transcript.entries")(function* ({
  rows,
  reader,
}: TranscriptEntriesOptions) {
  const inputs = Array.map(rows, directMessageInput);
  const messages = yield* loadAgentMessages({
    rows: inputs,
    audience: reader.audience,
    viewer: Option.some(reader.viewer),
    budget: AGENT_MESSAGE_BUDGETS.direct,
  });

  return Array.zipWith(
    inputs,
    messages,
    (input, message): DmAgentTranscriptEntry => ({
      id: input.id,
      author: input.authorName,
      createdAt: input.createdAt,
      header: message.header,
      text: message.body,
      reactionsLine: message.reactionsLine,
      notes: message.notes,
      fromReintersect: input.kind === "agent",
    }),
  );
});

const sideWhere = (side: DmTranscriptSide, { id, createdAt }: DmTranscriptAnchor) =>
  Match.value(side).pipe(
    Match.when("before", () => ({
      OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }],
    })),
    Match.when("after", () => ({
      OR: [{ createdAt: { gt: createdAt } }, { createdAt, id: { gt: id } }],
    })),
    Match.exhaustive,
  ) satisfies Prisma.MemberChatMessageWhereInput;

export interface LoadTranscriptSliceOptions {
  readonly conversation: DmTranscriptConversation;
  readonly side: DmTranscriptSide;
  readonly anchor: Option.Option<DmTranscriptAnchor>;
  readonly take: number;
  readonly reader: DmTranscriptReader;
}

export const loadTranscriptSlice = Effect.fn("dmExtras.agent.transcript.slice")(function* ({
  conversation,
  side,
  anchor,
  take,
  reader,
}: LoadTranscriptSliceOptions) {
  const db = yield* PrismaService;

  const direction = side === "before" ? "desc" : "asc";
  const rows = yield* db.memberChatMessage.findMany({
    where: {
      AND: [
        transcriptWhere(conversation),
        ...Option.toArray(Option.map(anchor, (from) => sideWhere(side, from))),
      ],
    },
    orderBy: [{ createdAt: direction }, { id: direction }],
    take: take + 1,
    select: AGENT_MESSAGE_DIRECT_SELECT,
  });
  const pageRows = Array.take(rows, take);
  const page = yield* transcriptEntries({
    rows: side === "before" ? Array.reverse(pageRows) : pageRows,
    reader,
  });

  yield* Effect.annotateCurrentSpan({
    "dm_agent.transcript_side": side,
    "dm_agent.transcript_messages": page.length,
  });

  return { entries: page, more: rows.length > take };
});

export interface FindTranscriptEntryOptions {
  readonly conversation: DmTranscriptConversation;
  readonly messageId: string;
  readonly reader: DmTranscriptReader;
}

export const findTranscriptEntry = Effect.fn("dmExtras.agent.transcript.entry")(function* ({
  conversation,
  messageId,
  reader,
}: FindTranscriptEntryOptions) {
  const db = yield* PrismaService;

  const row = yield* db.memberChatMessage.findFirst({
    where: { AND: [{ id: messageId }, transcriptWhere(conversation)] },
    select: AGENT_MESSAGE_DIRECT_SELECT,
  });
  const entries = yield* transcriptEntries({ rows: Array.fromNullable(row), reader });

  return Array.head(entries);
});

export const countTranscript = Effect.fn("dmExtras.agent.transcript.count")(function* (
  conversation: DmTranscriptConversation,
) {
  const db = yield* PrismaService;

  return yield* db.memberChatMessage.count({ where: transcriptWhere(conversation) });
});

export const transcriptEntryHeading = ({ header }: DmAgentTranscriptEntry) => header;

export const transcriptEntryBody = ({ text, reactionsLine, notes }: DmAgentTranscriptEntry) =>
  Array.join([text, ...Option.toArray(reactionsLine), ...surfacedLines(notes)], "\n");
