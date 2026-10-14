import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option, String } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { briefText, personLabel } from "#ai/execute/text";
import { pairMessageWhere } from "#ai/tools/audience";

export const DM_AGENT_MESSAGE_MAX_CHARS = 2000;

const REINTERSECT_AUTHOR = "Reintersect";

const TRANSCRIPT_KINDS = ["message", "agent"] as const;

const TRANSCRIPT_SELECT = {
  id: true,
  kind: true,
  content: true,
  createdAt: true,
  fromMember: { select: { user: { select: { firstName: true, lastName: true } } } },
} satisfies Prisma.MemberChatMessageSelect;

type TranscriptRow = Prisma.MemberChatMessageGetPayload<{ select: typeof TRANSCRIPT_SELECT }>;

export interface DmAgentTranscriptEntry {
  readonly id: string;
  readonly author: string;
  readonly createdAt: Date;
  readonly text: string;
  readonly truncated: boolean;
  readonly fromReintersect: boolean;
}

export interface DmTranscriptConversation {
  readonly memberIds: readonly [string, string];
  readonly organizationId: string;
}

export type DmTranscriptAnchor = Pick<DmAgentTranscriptEntry, "id" | "createdAt">;

export type DmTranscriptSide = "before" | "after";

export const transcriptWhere = ({ memberIds, organizationId }: DmTranscriptConversation) =>
  ({
    kind: { in: [...TRANSCRIPT_KINDS] },
    fromMember: { organizationId },
    ...pairMessageWhere({ memberIds }),
  }) satisfies Prisma.MemberChatMessageWhereInput;

const entryOf = (row: TranscriptRow): DmAgentTranscriptEntry => {
  const text = String.trim(briefText(agentDocToMarkdown(row.content as JSONContent)));
  const truncated = text.length > DM_AGENT_MESSAGE_MAX_CHARS;
  const fromReintersect = row.kind === "agent";

  return {
    id: row.id,
    author: fromReintersect ? REINTERSECT_AUTHOR : personLabel(row.fromMember.user),
    createdAt: row.createdAt,
    text: truncated ? String.trimEnd(text.slice(0, DM_AGENT_MESSAGE_MAX_CHARS)) : text,
    truncated,
    fromReintersect,
  };
};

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
}

export const loadTranscriptSlice = Effect.fn("dmExtras.agent.transcript.slice")(function* ({
  conversation,
  side,
  anchor,
  take,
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
    select: TRANSCRIPT_SELECT,
  });
  const page = Array.map(Array.take(rows, take), entryOf);

  yield* Effect.annotateCurrentSpan({
    "dm_agent.transcript_side": side,
    "dm_agent.transcript_messages": page.length,
  });

  return {
    entries: side === "before" ? Array.reverse(page) : page,
    more: rows.length > take,
  };
});

export interface FindTranscriptEntryOptions {
  readonly conversation: DmTranscriptConversation;
  readonly messageId: string;
}

export const findTranscriptEntry = Effect.fn("dmExtras.agent.transcript.entry")(function* ({
  conversation,
  messageId,
}: FindTranscriptEntryOptions) {
  const db = yield* PrismaService;

  const row = yield* db.memberChatMessage.findFirst({
    where: { AND: [{ id: messageId }, transcriptWhere(conversation)] },
    select: TRANSCRIPT_SELECT,
  });

  return Option.map(Option.fromNullable(row), entryOf);
});

export const countTranscript = Effect.fn("dmExtras.agent.transcript.count")(function* (
  conversation: DmTranscriptConversation,
) {
  const db = yield* PrismaService;

  return yield* db.memberChatMessage.count({ where: transcriptWhere(conversation) });
});

export const transcriptEntryHeading = ({ author, createdAt }: DmAgentTranscriptEntry) =>
  `### ${author} at ${createdAt.toISOString()}`;

export const transcriptEntryBody = ({ text, truncated }: DmAgentTranscriptEntry) =>
  `${text}${truncated ? " [… truncated]" : ""}`;
