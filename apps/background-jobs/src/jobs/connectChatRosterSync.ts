import { Effect, Option } from "effect";
import { syncChatRoster } from "#connect/chat/roster";
import { ConnectChatRosterSyncDefinition } from "#jobDefinitions/connectChatRosterSync";
import { implementJob } from "#lib/jobs/index";

export const ConnectChatRosterSync = implementJob(ConnectChatRosterSyncDefinition, {
  run: Effect.fn("ConnectChatRosterSyncJob.run")(function* ({ peerId, externalUserIds }) {
    const outcome = yield* syncChatRoster({
      peerId,
      externalUserIds: Option.fromNullable(externalUserIds),
    }).pipe(Effect.annotateLogs("connect.peer_id", peerId));

    yield* Effect.annotateCurrentSpan({
      "connect.peer_id": peerId,
      "connect.roster.outcome": outcome._tag,
    });
    yield* Effect.logInfo("Synced a chat roster", { peerId, outcome });
  }),
});
