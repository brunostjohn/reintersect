import { Effect, Option, Schema } from "effect";
import { syncChatRoster } from "#connect/chat/roster";
import { createJob } from "#lib/jobs/index";

export const ConnectChatRosterSync = createJob({
  id: "connect-chat-roster-sync",
  payload: Schema.Struct({
    peerId: Schema.String,
    externalUserIds: Schema.optional(Schema.Array(Schema.String)),
  }),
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
