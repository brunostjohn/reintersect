import type { Prisma } from "@reintersect/database";
import type { AgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { AgentBlockView } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { AgentMessageAccess } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import {
  AGENT_BLOCK,
  decodeAgentBlockAttrs,
  getMatchingNodes,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, HashMap, HashSet, Match, Option, pipe, String } from "effect";
import { briefText } from "#ai/execute/text";
import { chatReadersFor } from "#ai/tools/audience";
import { agentChatsEveryReaderReads } from "#ai/tools/chatReaders";
import { audienceAgentConversationWhere } from "./access.ts";
import { agentBlockKey } from "./render.ts";

const RESULT_MAX_CHARS = 240;

const ELLIPSIS = "…";

const UNTITLED = { execute: "Untitled run", chat: "Untitled chat" } as const;

interface ConversationState {
  readonly ongoingStreamId: string | null;
  readonly hasError: boolean;
  readonly queuePausedAt: Date | null;
}

const conversationStatus = (state: ConversationState | null) =>
  Option.match(Option.fromNullable(state), {
    onNone: () => "idle",
    onSome: (current) =>
      Match.value(current).pipe(
        Match.when(
          ({ ongoingStreamId }) => ongoingStreamId !== null,
          () => "working",
        ),
        Match.when({ hasError: true }, () => "failed"),
        Match.when(
          ({ queuePausedAt }) => queuePausedAt !== null,
          () => "paused",
        ),
        Match.orElse(() => "idle"),
      ),
  });

const resultLine = (text: string) => {
  const line = String.trim(briefText(text).replaceAll(/\s+/gu, " "));

  return line.length > RESULT_MAX_CHARS
    ? `${String.trimEnd(line.slice(0, RESULT_MAX_CHARS - ELLIPSIS.length))}${ELLIPSIS}`
    : line;
};

const blockIds = (blocks: ReadonlyArray<AgentBlockAttrs>, kinds: ReadonlyArray<string>) =>
  pipe(
    Array.filter(blocks, ({ kind }) => Array.contains(kinds, kind)),
    Array.map(({ id }) => id),
    Array.dedupe,
  );

interface LoadAgentBlocksOptions {
  readonly documents: ReadonlyArray<JSONContent>;
  readonly access: AgentMessageAccess;
  readonly circleWhere: Prisma.TeamWhereInput;
}

export const loadAgentBlocks = Effect.fn("ai.agentMessages.agentBlocks")(function* ({
  documents,
  access,
  circleWhere,
}: LoadAgentBlocksOptions) {
  const db = yield* PrismaService;

  const readers = yield* chatReadersFor(access.audience);
  const blocks = pipe(
    Array.flatMap(documents, (document) => getMatchingNodes(document, AGENT_BLOCK)),
    Array.filterMap(({ attrs }) => Either.getRight(decodeAgentBlockAttrs(attrs))),
  );
  const conversationIds = blockIds(blocks, ["run", "chat"]);
  const runIds = blockIds(blocks, ["decision"]);
  const conversationWhere = Option.filter(audienceAgentConversationWhere(access), () =>
    Array.isNonEmptyReadonlyArray(conversationIds),
  );
  const conversationLookup = Option.match(conversationWhere, {
    onNone: () => Effect.succeed([]),
    onSome: (readable) =>
      db.memberAgentConversation.findMany({
        where: { AND: [{ id: { in: conversationIds } }, readable] },
        select: {
          id: true,
          title: true,
          purpose: true,
          state: { select: { ongoingStreamId: true, hasError: true, queuePausedAt: true } },
        },
      }),
  });
  const decisionLookup = Effect.if(
    Array.isNonEmptyReadonlyArray(runIds) && Option.isSome(access.viewer),
    {
      onTrue: () =>
        db.teamMessageBoardPostDecisionRun.findMany({
          where: { id: { in: runIds }, post: { team: circleWhere } },
          select: {
            id: true,
            status: true,
            decision: { select: { titleText: true, summaryText: true } },
          },
        }),
      onFalse: () => Effect.succeed([]),
    },
  );
  const [found, decisionRuns] = yield* Effect.all([conversationLookup, decisionLookup], {
    concurrency: 2,
  });
  const conversations = yield* Option.match(readers, {
    onNone: () => Effect.succeed(found),
    onSome: (chat) =>
      Effect.map(
        agentChatsEveryReaderReads({ chat, conversationIds: Array.map(found, ({ id }) => id) }),
        (covered) => Array.filter(found, ({ id }) => HashSet.has(covered, id)),
      ),
  });

  return HashMap.fromIterable([
    ...Array.map(conversations, ({ id, title, purpose, state }) => {
      const kind = purpose === "chat" ? "chat" : "run";

      return [
        agentBlockKey({ kind, id }),
        {
          title: Option.getOrElse(
            Option.filter(Option.fromNullable(title), String.isNonEmpty),
            () => UNTITLED[purpose],
          ),
          status: conversationStatus(state),
        } satisfies AgentBlockView,
      ] as const;
    }),
    ...Array.map(
      decisionRuns,
      ({ id, status, decision }) =>
        [
          agentBlockKey({ kind: "decision", id }),
          {
            title: decision?.titleText ?? "Decision draft",
            status,
            result: Option.getOrUndefined(
              Option.filter(
                Option.map(Option.fromNullable(decision?.summaryText), resultLine),
                String.isNonEmpty,
              ),
            ),
          } satisfies AgentBlockView,
        ] as const,
    ),
  ]);
});
