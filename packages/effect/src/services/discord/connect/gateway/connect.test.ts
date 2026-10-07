import type {
  DiscordGatewayDispatch,
  DiscordGatewaySession,
  DiscordGatewaySessionStore,
} from "./types";
import { REST } from "@discordjs/rest";
import { describe, expect, it } from "@effect/vitest";
import { APIVersion, GatewayCloseCodes, GatewayDispatchEvents } from "discord-api-types/v10";
import { Array, Deferred, Effect, Exit, Layer, Option, Queue, Redacted, Ref, Scope } from "effect";
import { CONNECT_GATEWAY_INTENTS } from "#services/discord/connect/permissions";
import { DISCORD_EMULATOR_CONNECT_APP } from "#testFixtures/discordEmulator/apps";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { DiscordGatewayEmulator } from "#testFixtures/discordEmulator/gateway";
import { DiscordGatewayEmulatorTestLayer } from "#testFixtures/discordEmulator/layer";
import { seedDiscordEmulatorGuild } from "#testFixtures/discordEmulator/scenario";
import { connectDiscordGateway } from "./connect";
import { DiscordGatewayConnector } from "./connector";
import { DiscordGatewayFatalCloseError, DiscordGatewayOverflowError } from "./errors";

const TOKEN = Redacted.make(DISCORD_EMULATOR_CONNECT_APP.botToken);

const HELD_CONTENT = "hold";

const TestLayer = DiscordGatewayConnector.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(DiscordGatewayEmulatorTestLayer),
);

type SavedSessions = Array.NonEmptyReadonlyArray<Option.Option<DiscordGatewaySession>>;

const makeStore = (initial: Option.Option<DiscordGatewaySession>) =>
  Effect.map(Ref.make<SavedSessions>([initial]), (saves) => ({
    saves: Ref.get(saves),
    stored: Effect.map(Ref.get(saves), Array.lastNonEmpty),
    store: {
      load: Effect.map(Ref.get(saves), Array.lastNonEmpty),
      save: (session) => Ref.update(saves, Array.append(session)),
    } satisfies DiscordGatewaySessionStore,
  }));

const eventNames = (dispatches: ReadonlyArray<DiscordGatewayDispatch>) =>
  Array.map(dispatches, ({ t }) => t);

const closingScope = Effect.acquireRelease(Scope.make(), (scope) => Scope.close(scope, Exit.void));

interface OpenOptions {
  readonly store: DiscordGatewaySessionStore;
  readonly holds: boolean;
}

const open = Effect.fn("test.discordGateway.open")(function* ({ store, holds }: OpenOptions) {
  const connector = yield* DiscordGatewayConnector;

  const scope = yield* closingScope;
  const received = yield* Queue.unbounded<DiscordGatewayDispatch>();
  const holding = yield* Deferred.make<void>();

  const handle = yield* connector
    .connect({
      token: TOKEN,
      intents: CONNECT_GATEWAY_INTENTS,
      session: store,
      onDispatch: (dispatch) =>
        holds && JSON.stringify(dispatch.d).includes(HELD_CONTENT)
          ? Effect.zipRight(Deferred.succeed(holding, undefined), Effect.never)
          : Effect.asVoid(Queue.offer(received, dispatch)),
    })
    .pipe(Scope.extend(scope));

  return {
    handle,
    next: Queue.take(received),
    take: (count: number) => Effect.map(Queue.takeN(received, count), Array.fromIterable),
    holding: Deferred.await(holding),
    close: Scope.close(scope, Exit.void),
  };
});

describe("connectDiscordGateway", () => {
  it.scopedLive("identifies, hands dispatches over in order and keeps the session on close", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const gateway = yield* DiscordGatewayEmulator;

      const { guild, people, channels } = yield* seedDiscordEmulatorGuild;
      const { store, stored, saves } = yield* makeStore(Option.none());

      const first = yield* open({ store, holds: true });
      const started = yield* first.take(2);
      const posted = yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: "Can we ship?",
      });
      const message = yield* first.next;

      yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: HELD_CONTENT,
      });
      yield* first.holding;
      yield* first.close;

      const kept = yield* stored;
      const { sessions, sessionCount } = yield* gateway.until(({ connectionIds }) =>
        Array.isEmptyReadonlyArray(connectionIds),
      );

      expect(eventNames(started)).toStrictEqual([
        GatewayDispatchEvents.Ready,
        GatewayDispatchEvents.GuildCreate,
      ]);
      expect(started[1]).toMatchObject({ s: 2, d: { id: guild.id } });
      expect(message).toMatchObject({
        t: GatewayDispatchEvents.MessageCreate,
        s: 3,
        d: { id: posted.id, content: "Can we ship?", guild_id: guild.id },
      });
      expect(kept).toStrictEqual(
        Option.some({
          sessionId: sessions[0]?.id,
          resumeURL: gateway.url,
          sequence: 3,
          shardCount: 1,
          shardId: 0,
        }),
      );
      expect(yield* saves).toStrictEqual([Option.none(), kept]);
      expect(sessionCount).toBe(1);
      expect(sessions).toMatchObject([{ sequence: 4, connectionId: Option.none() }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.scopedLive("resumes the stored session and replays what was never handled", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const gateway = yield* DiscordGatewayEmulator;

      const { people, channels } = yield* seedDiscordEmulatorGuild;
      const { store } = yield* makeStore(Option.none());

      const first = yield* open({ store, holds: true });

      yield* first.take(2);
      yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: HELD_CONTENT,
      });
      yield* first.holding;
      yield* first.close;
      yield* emulator.post({
        as: people.linus.id,
        channelId: channels.launch.id,
        content: "Yes",
      });

      const second = yield* open({ store, holds: false });
      const replayed = yield* second.take(3);
      const { sessionCount } = yield* gateway.state;

      yield* second.close;

      expect(eventNames(replayed)).toStrictEqual([
        GatewayDispatchEvents.MessageCreate,
        GatewayDispatchEvents.MessageCreate,
        GatewayDispatchEvents.Resumed,
      ]);
      expect(replayed).toMatchObject([
        { s: 3, d: { content: HELD_CONTENT } },
        { s: 4, d: { content: "Yes" } },
        { s: 5 },
      ]);
      expect(sessionCount).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.scopedLive("identifies again when the stored session is gone", () =>
    Effect.gen(function* () {
      const gateway = yield* DiscordGatewayEmulator;

      yield* seedDiscordEmulatorGuild;

      const { store, stored } = yield* makeStore(
        Option.some({
          sessionId: "expired-session",
          resumeURL: gateway.url,
          sequence: 41,
          shardCount: 1,
          shardId: 0,
        }),
      );

      const connection = yield* open({ store, holds: false });
      const started = yield* connection.take(2);

      yield* connection.close;

      const kept = yield* stored;
      const { sessions } = yield* gateway.state;

      expect(eventNames(started)).toStrictEqual([
        GatewayDispatchEvents.Ready,
        GatewayDispatchEvents.GuildCreate,
      ]);
      expect(Option.map(kept, ({ sessionId }) => sessionId)).toStrictEqual(
        Array.head(Array.map(sessions, ({ id }) => id)),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.scopedLive("asks for a guild's members over the socket", () =>
    Effect.gen(function* () {
      const { guild } = yield* seedDiscordEmulatorGuild;
      const { store } = yield* makeStore(Option.none());

      const connection = yield* open({ store, holds: false });

      yield* connection.take(2);
      yield* connection.handle.requestGuildMembers(guild.id);

      const chunk = yield* connection.next;

      yield* connection.close;

      expect(chunk).toMatchObject({
        t: GatewayDispatchEvents.GuildMembersChunk,
        d: { guild_id: guild.id, chunk_index: 0, chunk_count: 1 },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.scopedLive("fails with a typed error when the gateway refuses the intents", () =>
    Effect.gen(function* () {
      const gateway = yield* DiscordGatewayEmulator;
      const { store, stored } = yield* makeStore(Option.none());

      yield* gateway.rejectNextIdentify(GatewayCloseCodes.DisallowedIntents);

      const refused = yield* Effect.exit(open({ store, holds: false }));
      const { sessionCount } = yield* gateway.state;

      expect(refused).toStrictEqual(
        Exit.fail(
          new DiscordGatewayFatalCloseError({
            code: GatewayCloseCodes.DisallowedIntents,
            reason: "disallowedIntents",
          }),
        ),
      );
      expect(sessionCount).toBe(0);
      expect(yield* stored).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.scopedLive("reports a fatal close on a connection that was ready", () =>
    Effect.gen(function* () {
      const gateway = yield* DiscordGatewayEmulator;

      yield* seedDiscordEmulatorGuild;

      const { store } = yield* makeStore(Option.none());
      const connection = yield* open({ store, holds: false });

      yield* connection.take(2);
      yield* gateway.close(GatewayCloseCodes.AuthenticationFailed);

      const failed = yield* Effect.exit(connection.handle.failed);

      yield* connection.close;

      expect(failed).toStrictEqual(
        Exit.fail(
          new DiscordGatewayFatalCloseError({
            code: GatewayCloseCodes.AuthenticationFailed,
            reason: "authenticationFailed",
          }),
        ),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.scopedLive("fails instead of dropping when the handler falls too far behind", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const gateway = yield* DiscordGatewayEmulator;

      const { people, channels } = yield* seedDiscordEmulatorGuild;
      const { store, stored } = yield* makeStore(Option.none());
      const rest = yield* Effect.acquireRelease(
        Effect.sync(() =>
          new REST({
            version: APIVersion,
            retries: 0,
            makeRequest: emulator.transport.makeRequest,
          }).setToken(Redacted.value(TOKEN)),
        ),
        (created) =>
          Effect.sync(() => {
            created.clearHashSweeper();
            created.clearHandlerSweeper();
          }),
      );
      const scope = yield* closingScope;

      const handle = yield* connectDiscordGateway({
        rest,
        token: TOKEN,
        intents: CONNECT_GATEWAY_INTENTS,
        gatewayUrl: Option.some(gateway.url),
        queueCapacity: 1,
        session: store,
        onDispatch: () => Effect.never,
      }).pipe(Scope.extend(scope));

      yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: "Can we ship?",
      });

      const failed = yield* Effect.exit(handle.failed);

      yield* Scope.close(scope, Exit.void);

      expect(failed).toStrictEqual(Exit.fail(new DiscordGatewayOverflowError({ capacity: 1 })));
      expect(yield* stored).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );
});
