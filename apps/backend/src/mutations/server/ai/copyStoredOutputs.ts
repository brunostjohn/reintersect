import type { TranscriptRows } from "@reintersect/database/agentTranscript";
import { PrismaService } from "@reintersect/database";
import { isStoredToolOutput } from "@reintersect/database/agentTranscript";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";

const OUTPUT_COPY_CHUNK_SIZE = 10;

interface StoredOutputCopy {
  readonly sourceItemId: string;
  readonly itemId: string;
}

interface CopiedSourceItem {
  readonly id: string;
  readonly toolCallId: string | null;
}

interface StoredOutputCopiesOptions {
  readonly sourceItems: ReadonlyArray<CopiedSourceItem>;
  readonly rows: Pick<TranscriptRows, "items" | "details">;
}

export const storedOutputCopies = ({ sourceItems, rows }: StoredOutputCopiesOptions) => {
  const sourceItemIdByCall = HashMap.fromIterable(
    Array.filterMap(sourceItems, ({ id, toolCallId }) =>
      Option.map(Option.fromNullable(toolCallId), (call) => [call, id] as const),
    ),
  );
  const storedItemIds = HashSet.fromIterable(
    Array.filterMap(rows.details, ({ itemId, part }) =>
      "output" in part && isStoredToolOutput(part.output) ? Option.some(itemId) : Option.none(),
    ),
  );

  return Array.filterMap(rows.items, ({ id, toolCallId }) =>
    pipe(
      Option.fromNullable(toolCallId),
      Option.filter(() => HashSet.has(storedItemIds, id)),
      Option.flatMap((call) => HashMap.get(sourceItemIdByCall, call)),
      Option.map((sourceItemId) => ({ sourceItemId, itemId: id })),
    ),
  );
};

interface CopyStoredOutputsOptions {
  readonly sourceConversationId: string;
  readonly conversationId: string;
  readonly copies: ReadonlyArray<StoredOutputCopy>;
}

export const copyStoredOutputs = Effect.fn("ai.copyConversation.copyStoredOutputs")(function* ({
  sourceConversationId,
  conversationId,
  copies,
}: CopyStoredOutputsOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "gen_ai.conversation.id": conversationId,
    "copy.stored_outputs": copies.length,
  });

  yield* Effect.forEach(
    Array.chunksOf(copies, OUTPUT_COPY_CHUNK_SIZE),
    (chunk) =>
      Effect.gen(function* () {
        const itemIdBySource = HashMap.fromIterable(
          Array.map(chunk, ({ sourceItemId, itemId }) => [sourceItemId, itemId] as const),
        );
        const outputs = yield* db.memberAgentConversationAssistantItemOutput.findMany({
          where: {
            conversationId: sourceConversationId,
            itemId: { in: Array.map(chunk, ({ sourceItemId }) => sourceItemId) },
          },
          select: { itemId: true, output: true },
        });

        yield* db.memberAgentConversationAssistantItemOutput.createMany({
          data: Array.filterMap(outputs, ({ itemId, output }) =>
            Option.map(HashMap.get(itemIdBySource, itemId), (copiedItemId) => ({
              itemId: copiedItemId,
              conversationId,
              output,
            })),
          ),
          skipDuplicates: true,
        });
      }),
    { discard: true },
  );
});
