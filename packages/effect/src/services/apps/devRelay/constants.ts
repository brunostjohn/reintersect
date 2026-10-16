import { Duration, Schedule } from "effect";

const KEY_PREFIX = "reintersect:apps:dev-relay";

export const APP_DEV_RELAY_REGISTRY_TTL = Duration.seconds(45);

export const APP_DEV_RELAY_RESUBSCRIBE = Schedule.exponential("500 millis").pipe(
  Schedule.union(Schedule.spaced("30 seconds")),
  Schedule.jittered,
);

export const appDevRelayRegistryKey = (installId: string) => `${KEY_PREFIX}:${installId}`;

export const appDevRelayReplicaChannel = (replicaId: string) =>
  `${KEY_PREFIX}:replica:${replicaId}`;
