import { DiscordEmulator, DiscordGatewayEmulator } from "@reintersect/effect/test/discordEmulator";
import { Effect, Layer, ManagedRuntime } from "effect";

const ConnectEmulatorLayer = DiscordGatewayEmulator.Default.pipe(
  Layer.provideMerge(DiscordEmulator.Default),
);

export const startDiscordConnectEmulator = async () => {
  const runtime = ManagedRuntime.make(ConnectEmulatorLayer);
  const { emulator, gateway } = await runtime.runPromise(
    Effect.all({ emulator: DiscordEmulator, gateway: DiscordGatewayEmulator }),
  );

  return {
    emulator,
    gateway,
    gatewayPort: Number(new URL(gateway.url).port),
    run: <A, E>(effect: Effect.Effect<A, E>) => runtime.runPromise(effect),
    dispose: () => runtime.dispose(),
  };
};

export type FakeDiscordConnect = Awaited<ReturnType<typeof startDiscordConnectEmulator>>;
