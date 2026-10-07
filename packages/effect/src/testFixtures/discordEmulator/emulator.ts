import type { DiscordEmulatorInteractionSeed } from "#testFixtures/discordEmulator/interactions";
import type {
  DiscordEmulatorAttempt,
  DiscordEmulatorFault,
  DiscordEmulatorGatewaySink,
  DiscordEmulatorReply,
  DiscordEmulatorStep,
  DiscordEmulatorStore,
  DiscordEmulatorTransition,
  DiscordEmulatorTransport,
} from "#testFixtures/discordEmulator/types";
import { Array, Clock, ConfigProvider, Effect, Either, Option, Ref, Runtime } from "effect";
import { makeActions } from "#testFixtures/discordEmulator/actions";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DISCORD_EMULATOR_IMPORT_APP,
} from "#testFixtures/discordEmulator/apps";
import { makeChannelSeeds } from "#testFixtures/discordEmulator/channelSeeding";
import { makeGuildSeeds } from "#testFixtures/discordEmulator/guildSeeding";
import { makeInspection } from "#testFixtures/discordEmulator/inspection";
import {
  draftInteraction,
  makeSigningKey,
  signInteraction,
} from "#testFixtures/discordEmulator/interactions";
import { makeMembership } from "#testFixtures/discordEmulator/membership";
import { routeRequest } from "#testFixtures/discordEmulator/router";
import { INITIAL_DISCORD_EMULATOR_STATE, transition } from "#testFixtures/discordEmulator/state";
import { parseRequest, toResponse } from "#testFixtures/discordEmulator/transport";

export class DiscordEmulator extends Effect.Service<DiscordEmulator>()(
  "@reintersect/effect/testFixtures/DiscordEmulator",
  {
    effect: Effect.gen(function* () {
      const states = yield* Ref.make(INITIAL_DISCORD_EMULATOR_STATE);
      const gateway = yield* Ref.make(Option.none<DiscordEmulatorGatewaySink>());

      const signingKey = yield* makeSigningKey;
      const runPromise = Runtime.runPromise(yield* Effect.runtime<never>());

      const commit = <A>(step: DiscordEmulatorStep<A>) =>
        Effect.gen(function* () {
          const nowMs = yield* Clock.currentTimeMillis;

          const { value, dispatches } = yield* Ref.modify(states, (state) => {
            const stepped = step({ ...state, nowMs });

            return [stepped, stepped.state] as const;
          });
          const sink = yield* Ref.get(gateway);

          yield* Effect.transposeMapOption(sink, ({ dispatch }) =>
            Effect.forEach(dispatches, dispatch, { discard: true }),
          );

          return value;
        });

      const perform = <A>(attempt: DiscordEmulatorAttempt<A>) =>
        commit(
          (state): DiscordEmulatorTransition<Either.Either<A, DiscordEmulatorReply>> =>
            Either.match(attempt(state), {
              onLeft: (refusal) => transition(state, Either.left(refusal)),
              onRight: (stepped) => ({ ...stepped, value: Either.right(stepped.value) }),
            }),
        ).pipe(
          Effect.flatMap((outcome) =>
            Either.match(outcome, {
              onLeft: ({ status, body }) =>
                Effect.dieMessage(
                  `The Discord emulator refused the action: ${status} ${JSON.stringify(body)}`,
                ),
              onRight: (value) => Effect.succeed(value),
            }),
          ),
        );

      const store: DiscordEmulatorStore = {
        commit,
        perform,
        read: (select) => Effect.map(Ref.get(states), select),
      };
      const transport: DiscordEmulatorTransport = {
        makeRequest: (url, init) =>
          runPromise(Effect.map(commit(routeRequest(parseRequest(url, init))), toResponse)),
      };

      const interaction = Effect.fn("discordEmulator.interaction")(function* (
        seed: DiscordEmulatorInteractionSeed,
      ) {
        const issued = yield* perform(draftInteraction(seed));
        const request = yield* signInteraction({
          privateKey: signingKey.privateKey,
          payload: issued.payload,
        });

        return { ...issued, request };
      });

      return {
        transport,
        publicKey: signingKey.publicKeyHex,
        config: ConfigProvider.fromMap(
          new Map([
            ["DISCORD_CONNECT_CLIENT_ID", DISCORD_EMULATOR_CONNECT_APP.clientId],
            ["DISCORD_CONNECT_CLIENT_SECRET", DISCORD_EMULATOR_CONNECT_APP.clientSecret],
            ["DISCORD_CONNECT_BOT_TOKEN", DISCORD_EMULATOR_CONNECT_APP.botToken],
            ["DISCORD_CONNECT_PUBLIC_KEY", signingKey.publicKeyHex],
            ["DISCORD_IMPORT_CLIENT_ID", DISCORD_EMULATOR_IMPORT_APP.clientId],
            ["DISCORD_IMPORT_CLIENT_SECRET", DISCORD_EMULATOR_IMPORT_APP.clientSecret],
            ["DISCORD_IMPORT_BOT_TOKEN", DISCORD_EMULATOR_IMPORT_APP.botToken],
          ]),
        ),
        interaction,
        attachGateway: (sink: DiscordEmulatorGatewaySink) =>
          Effect.zipRight(
            Ref.set(gateway, Option.some(sink)),
            Ref.update(states, (state) => ({ ...state, gatewayUrl: Option.some(sink.url) })),
          ),
        failNext: (fault: DiscordEmulatorFault) =>
          commit((state) =>
            transition({ ...state, faults: Array.append(state.faults, fault) }, undefined),
          ),
        ...makeGuildSeeds(store),
        ...makeChannelSeeds(store),
        ...makeActions(store),
        ...makeMembership(store),
        ...makeInspection(store),
      };
    }),
  },
) {}
