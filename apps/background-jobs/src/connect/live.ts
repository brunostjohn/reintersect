import { Effect, Layer } from "effect";
import { ConnectAppliersLive } from "#connect/appliers";
import { ConnectDrainLive, ConnectWakePollOnly } from "#connect/drain";
import { DbObjectsGateLive } from "#dbObjectsCheck";

export const ConnectLive = ConnectDrainLive.pipe(
  Layer.provide(Layer.merge(ConnectAppliersLive, ConnectWakePollOnly)),
  Layer.provide(DbObjectsGateLive),
  Layer.catchAll((error) =>
    Layer.effectDiscard(Effect.logError("Connect drain disabled at boot", { error })),
  ),
);
