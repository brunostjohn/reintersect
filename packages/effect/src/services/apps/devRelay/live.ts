import { Effect, Layer } from "effect";
import { AppDevRelay } from "#services/apps/delivery/seams";
import { AppDevRelayHub } from "./hub";

export const AppDevRelayLive = Layer.effect(
  AppDevRelay,
  Effect.map(AppDevRelayHub, ({ deliver }) => ({ deliver })),
).pipe(Layer.provideMerge(AppDevRelayHub.Default));
