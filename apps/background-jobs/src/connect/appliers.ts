import { Effect, Layer } from "effect";
import { ReintersectApplier } from "#connect/applyReintersect";
import { DiscordApplier } from "#connect/discord/applier";
import { SlackApplier } from "#connect/slack/deliverSlack";
import { ConnectAppliers } from "#connect/types";

export const ConnectAppliersLive = Layer.effect(
  ConnectAppliers,
  Effect.gen(function* () {
    const reintersect = yield* ReintersectApplier;
    const slack = yield* SlackApplier;
    const discord = yield* DiscordApplier;

    return { reintersect, slack, discord };
  }),
).pipe(
  Layer.provide(
    Layer.mergeAll(ReintersectApplier.Default, SlackApplier.Default, DiscordApplier.Default),
  ),
);
