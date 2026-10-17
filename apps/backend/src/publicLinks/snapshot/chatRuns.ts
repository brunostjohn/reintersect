import type { PublicChatAgentCard, PublicChatRunState } from "@reintersect/effect/types";
import type { PublicMessageRow } from "./chatRows";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import { Array, Effect, HashMap, Option } from "effect";
import { DbError } from "#errors/index";
import { agentBlocks } from "./chatBody";

export interface RunProgress {
  readonly hasError: boolean;
  readonly ongoingStreamId: string | null;
  readonly generationRequestedAt: Date | null;
}

export const runState = ({
  hasError,
  ongoingStreamId,
  generationRequestedAt,
}: RunProgress): PublicChatRunState => {
  if (hasError) return "failed";
  if (ongoingStreamId !== null || generationRequestedAt !== null) return "running";

  return "succeeded";
};

export interface LoadRunCardsOptions {
  readonly rows: ReadonlyArray<PublicMessageRow>;
  readonly organizationId: string;
}

export const loadRunCards = Effect.fn("publicLinks.snapshot.runCards")(function* ({
  rows,
  organizationId,
}: LoadRunCardsOptions) {
  const db = yield* PrismaService;

  const runIds = Array.dedupe(
    Array.flatMap(rows, ({ content }) =>
      Array.filterMap(agentBlocks(content), ({ kind, id }) =>
        Option.liftPredicate(id, () => kind === "run"),
      ),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(runIds)) return HashMap.empty<string, PublicChatAgentCard>();

  const runs = yield* db.memberAgentConversation
    .findMany({
      where: { id: { in: runIds }, organizationId, deletedAt: null },
      select: { id: true, title: true, ...conversationTurnStateSelect },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared runs" })));

  return HashMap.fromIterable(
    Array.map(
      runs,
      (run) =>
        [
          run.id,
          {
            kind: "run",
            title: run.title,
            state: runState(conversationTurnState(run)),
          } satisfies PublicChatAgentCard,
        ] as const,
    ),
  );
});
