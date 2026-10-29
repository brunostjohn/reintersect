import { createId } from "@paralleldrive/cuid2";
import { Config, Effect } from "effect";

export class ReplicaIdentity extends Effect.Service<ReplicaIdentity>()(
  "@reintersect/backend/collab/ReplicaIdentity",
  {
    effect: Effect.gen(function* () {
      const replica = yield* Config.string("RAILWAY_REPLICA_ID").pipe(Config.withDefault("local"));
      const instance = yield* Effect.sync(createId);

      return { replicaKey: `${replica}:${instance}` };
    }),
  },
) {}
