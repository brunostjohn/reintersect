import { Effect, Layer } from "effect";
import { DiscordConnect } from "#services/discord/connect/service";
import { Discord } from "#services/discord/service";
import { DiscordTransport } from "#services/discord/transport";
import { DiscordInteractionVerifier } from "#services/webhooks/discord";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { DiscordGatewayEmulator } from "#testFixtures/discordEmulator/gateway";

const EmulatedPlatform = Layer.unwrapEffect(
  Effect.map(DiscordEmulator, ({ transport, config }) =>
    Layer.merge(
      Layer.succeed(DiscordTransport, DiscordTransport.make(transport)),
      Layer.setConfigProvider(config),
    ),
  ),
).pipe(Layer.provideMerge(DiscordEmulator.Default));

const EmulatedGatewayPlatform = Layer.unwrapEffect(
  Effect.map(DiscordGatewayEmulator, ({ config }) => Layer.setConfigProvider(config)),
).pipe(Layer.provideMerge(DiscordGatewayEmulator.Default), Layer.provideMerge(EmulatedPlatform));

const EmulatedServices = Layer.mergeAll(
  DiscordConnect.DefaultWithoutDependencies,
  Discord.DefaultWithoutDependencies,
  DiscordInteractionVerifier.Default,
);

export const DiscordEmulatorTestLayer = EmulatedServices.pipe(Layer.provideMerge(EmulatedPlatform));

export const DiscordGatewayEmulatorTestLayer = EmulatedServices.pipe(
  Layer.provideMerge(EmulatedGatewayPlatform),
);
