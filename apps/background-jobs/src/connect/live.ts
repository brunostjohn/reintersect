import { Effect, Layer } from "effect";
import { ConnectAppliersLive } from "#connect/appliers";
import { ConnectDrainLive } from "#connect/drain";
import { ConnectWakeLive } from "#connect/wake";
import { DbObjectsGateLive } from "#dbObjectsCheck";

export const ConnectLive = ConnectDrainLive.pipe(
  Layer.provide(Layer.merge(ConnectAppliersLive, ConnectWakeLive)),
  Layer.provide(DbObjectsGateLive),
  Layer.catchAll((error) =>
    Layer.effectDiscard(Effect.logError("Connect drain disabled at boot", { error })),
  ),
);
