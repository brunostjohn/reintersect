import type { ChatSliceCursor } from "#chatImport/chat/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { openImportCircle } from "#chatImport/chat/circle";
import { writeLateRows } from "#chatImport/chat/late";
import { loadChatChannels, loadChatSlice } from "#chatImport/chat/slice";
import { isChatMode } from "#chatImport/chatMode";
import { ChatImportScheduling } from "#chatImport/scheduling";

const FILES_SETTLED_RESTART_KEY = "files-settled";

interface ReconcilePage {
  readonly after: Option.Option<ChatSliceCursor>;
  readonly pages: number;
  readonly done: boolean;
}

export interface ReconcileLateRowsOptions {
  readonly chatImport: ChatImportRow;
  readonly teamId: string;
}

export const reconcileLateRows = Effect.fn("chatImport.chat.reconcileLateRows")(function* ({
  chatImport,
  teamId,
}: ReconcileLateRowsOptions) {
  const channels = yield* loadChatChannels({
    importId: chatImport.id,
    teamId,
    windowStartAt: chatImport.windowStartAt,
  });
  const sourceChannelIds = Array.map(
    [...channels.open, ...channels.liveFolds],
    ({ sourceChannelId }) => sourceChannelId,
  );
  const reconcilePage = (after: Option.Option<ChatSliceCursor>) =>
    loadChatSlice({
      importId: chatImport.id,
      teamId,
      sourceChannelIds,
      after,
      where: { files: { some: { status: { in: ["uploaded", "failed", "skipped"] } } } },
    }).pipe(
      Effect.tap(({ rows }) =>
        writeLateRows({ chatImport, found: Array.map(rows, (row) => ({ teamId, row })) }),
      ),
      Effect.map(({ nextCursor }) => nextCursor),
    );
  const start: ReconcilePage = { after: Option.none(), pages: 0, done: false };
  const reconciled = yield* Effect.iterate(start, {
    while: ({ done }) => !done,
    body: (page) =>
      reconcilePage(page.after).pipe(
        Effect.map(
          (next): ReconcilePage => ({
            after: next,
            pages: page.pages + 1,
            done: Option.isNone(next),
          }),
        ),
      ),
  });

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": chatImport.id,
    "chat_import.chat.team_id": teamId,
    "chat_import.chat.reconcile_pages": reconciled.pages,
  });
});

export const reconcileImportLateRows = Effect.fn("chatImport.chat.reconcileImportLateRows")(
  function* (chatImport: ChatImportRow) {
    const db = yield* PrismaService;
    const scheduling = yield* ChatImportScheduling;

    if (!isChatMode(chatImport)) return;

    const importId = chatImport.id;
    const groups = yield* db.chatImportGroup.findMany({
      where: { importId, confirmed: true, teamId: { not: null } },
      distinct: ["teamId"],
      select: { teamId: true },
    });
    const chatTeamIds = yield* Effect.filter(
      Array.filterMap(groups, ({ teamId }) => Option.fromNullable(teamId)),
      (teamId) => Effect.map(openImportCircle(teamId), Option.isSome),
    );

    yield* Effect.forEach(chatTeamIds, (teamId) => reconcileLateRows({ chatImport, teamId }), {
      discard: true,
    });

    if (chatImport.followUpsScheduledAt === null) return;

    const openFolds = yield* db.chatImportGroup.findMany({
      where: {
        importId,
        confirmed: true,
        teamId: { in: [...chatTeamIds] },
        promotionCompletedAt: null,
        channels: { some: { decision: "fold", foldedPostId: null, foldSkipReason: null } },
      },
      distinct: ["teamId"],
      select: { teamId: true },
    });
    const restarts = Array.filterMap(openFolds, ({ teamId }) => Option.fromNullable(teamId));

    yield* Effect.annotateCurrentSpan({
      "chat_import.id": importId,
      "chat_import.chat.reconciled_circles": chatTeamIds.length,
      "chat_import.chat.open_fold_restarts": restarts.length,
    });
    yield* Effect.forEach(
      restarts,
      (teamId) => scheduling.promote({ importId, teamId, restartKey: FILES_SETTLED_RESTART_KEY }),
      { discard: true },
    );
  },
);
