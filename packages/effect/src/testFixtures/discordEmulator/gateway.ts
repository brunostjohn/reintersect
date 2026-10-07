import type { DiscordGatewayConnection } from "#testFixtures/discordEmulator/gatewayServer";
import type {
  DiscordGatewayFrame,
  DiscordGatewayOutbound,
  DiscordGatewayPublication,
  DiscordGatewayState,
} from "#testFixtures/discordEmulator/gatewaySessions";
import { GatewayOpcodes } from "discord-api-types/v10";
import {
  Array,
  ConfigProvider,
  Effect,
  HashMap,
  Option,
  pipe,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { makeGatewayProtocol } from "#testFixtures/discordEmulator/gatewayProtocol";
import { listenGateway } from "#testFixtures/discordEmulator/gatewayServer";
import {
  controlFrame,
  detach,
  INITIAL_DISCORD_GATEWAY_STATE,
  invalidate,
  publish,
} from "#testFixtures/discordEmulator/gatewaySessions";

const INVALIDATING_CLOSE_CODES: ReadonlyArray<number> = [1000, 1001];

export class DiscordGatewayEmulator extends Effect.Service<DiscordGatewayEmulator>()(
  "@reintersect/effect/testFixtures/DiscordGatewayEmulator",
  {
    scoped: Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const state = yield* SubscriptionRef.make(INITIAL_DISCORD_GATEWAY_STATE);
      const connections = yield* Ref.make(HashMap.empty<number, DiscordGatewayConnection>());

      const deliver = (outbound: ReadonlyArray<DiscordGatewayOutbound>) =>
        Effect.flatMap(Ref.get(connections), (open) =>
          Effect.forEach(
            outbound,
            ({ connectionId, frame }) =>
              Option.match(HashMap.get(open, connectionId), {
                onNone: () => Effect.void,
                onSome: (connection) => connection.send(frame),
              }),
            { discard: true },
          ),
        );
      const dispatch = (publication: DiscordGatewayPublication) =>
        Effect.flatMap(
          SubscriptionRef.modify(state, (current) => publish(current, publication)),
          deliver,
        );
      const broadcast = (frame: DiscordGatewayFrame) =>
        Effect.flatMap(Ref.get(connections), (open) =>
          Effect.forEach(HashMap.values(open), (connection) => connection.send(frame), {
            discard: true,
          }),
        );
      const { receive, drop } = makeGatewayProtocol({ state, world: emulator.snapshot, dispatch });

      const url = yield* listenGateway({
        onOpen: (connection) =>
          Effect.gen(function* () {
            yield* Ref.update(connections, HashMap.set(connection.id, connection));

            const { heartbeatIntervalMs } = yield* SubscriptionRef.updateAndGet(
              state,
              (current) => ({
                ...current,
                connectionIds: Array.append(current.connectionIds, connection.id),
              }),
            );

            yield* connection.send(
              controlFrame(GatewayOpcodes.Hello, { heartbeat_interval: heartbeatIntervalMs }),
            );
          }),
        onMessage: receive,
        onClose: (connection, code) =>
          Effect.zipRight(
            Ref.update(connections, HashMap.remove(connection.id)),
            SubscriptionRef.update(state, (current) => {
              const closed = {
                ...current,
                connectionIds: Array.filter(current.connectionIds, (id) => id !== connection.id),
              };

              return Option.exists(code, (value) => Array.contains(INVALIDATING_CLOSE_CODES, value))
                ? invalidate(closed, connection.id)
                : detach(closed, connection.id);
            }),
          ),
      });

      yield* emulator.attachGateway({ url, dispatch });

      return {
        url,
        config: pipe(
          ConfigProvider.fromMap(new Map([["DISCORD_GATEWAY_URL", url]])),
          ConfigProvider.orElse(() => emulator.config),
        ),
        dispatch: (type: string, data: unknown) => dispatch({ type, data }),
        close: (code: number) =>
          Effect.flatMap(Ref.get(connections), (open) =>
            Effect.forEach(HashMap.values(open), (connection) => drop(connection, code), {
              discard: true,
            }),
          ),
        invalidateSessions: Effect.zipRight(
          SubscriptionRef.update(state, (current) => ({ ...current, sessions: [] })),
          broadcast(controlFrame(GatewayOpcodes.InvalidSession, false)),
        ),
        requestReconnect: broadcast(controlFrame(GatewayOpcodes.Reconnect, null)),
        rejectNextIdentify: (code: number) =>
          SubscriptionRef.update(state, (current) => ({
            ...current,
            identifyRejection: Option.some(code),
          })),
        setHeartbeatAcks: (heartbeatAcks: boolean) =>
          SubscriptionRef.update(state, (current) => ({ ...current, heartbeatAcks })),
        setHeartbeatInterval: (heartbeatIntervalMs: number) =>
          SubscriptionRef.update(state, (current) => ({ ...current, heartbeatIntervalMs })),
        state: SubscriptionRef.get(state),
        until: (ready: (current: DiscordGatewayState) => boolean) =>
          Effect.orDie(Effect.flatten(Stream.runHead(Stream.filter(state.changes, ready)))),
      };
    }),
  },
) {}
