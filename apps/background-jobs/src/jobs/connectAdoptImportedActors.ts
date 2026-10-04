import { Effect, Schema } from "effect";
import { adoptImportedActorsForSlackPeer } from "#connect/slack/adopt";
import { createJob } from "#lib/jobs/index";

export const ConnectAdoptImportedActors = createJob({
  id: "connect-adopt-imported-actors",
  payload: Schema.Struct({ peerId: Schema.String, slackTeamId: Schema.String }),
  run: Effect.fn("ConnectAdoptImportedActorsJob.run")(function* ({ peerId, slackTeamId }) {
    yield* adoptImportedActorsForSlackPeer({ peerId, slackTeamId });
  }),
});
