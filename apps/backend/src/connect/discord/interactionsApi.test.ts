import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { m } from "@reintersect/copy/messages";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { Array, Effect, Layer, Schedule } from "effect";
import { ConnectDiscordInteractionsApi } from "#api";
import { seedSlackInvite } from "#connect/slackTestFixtures";
import { ConnectDiscordInteractionsApiLive } from "./interactionsApi";
import { connectDiscordChannel, DiscordConnectTestLayer, seedDiscordGuild } from "./testFixtures";

const DiscordInteractionsTestApi = HttpApi.make("Api").add(ConnectDiscordInteractionsApi);

const INTERACTIONS_URL = "https://api.reintersect.test/connect/discord/interactions";

const InteractionsApiTestLayer = Layer.mergeAll(
  DiscordConnectTestLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

interface IssuedInteraction {
  readonly payload: unknown;
  readonly request: { readonly headers: Readonly<Record<string, string | undefined>> };
}

const webRequest = ({ payload, request }: IssuedInteraction, signature?: string) =>
  new Request(INTERACTIONS_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-signature-ed25519": signature ?? request.headers["x-signature-ed25519"] ?? "",
      "x-signature-timestamp": request.headers["x-signature-timestamp"] ?? "",
    },
    body: JSON.stringify(payload),
  });

const makeDiscordClient = Effect.gen(function* () {
  const emulator = yield* DiscordEmulator;
  const services =
    yield* Effect.context<Layer.Layer.Context<typeof ConnectDiscordInteractionsApiLive>>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    Layer.merge(
      HttpLayerRouter.addHttpApi(DiscordInteractionsTestApi).pipe(
        Layer.provide(ConnectDiscordInteractionsApiLive),
        Layer.provide(Layer.mergeAll(Layer.succeedContext(services), HttpServer.layerContext)),
      ),
      Layer.setConfigProvider(emulator.config),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (request: Request) => Effect.promise(() => handler(request));
});

describe("ConnectDiscordInteractionsApiLive", () => {
  it.live("answers the ping and refuses a forged signature with 401", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const post = yield* makeDiscordClient;
      const ping = yield* emulator.interaction({ kind: "ping" });

      const answered = yield* post(webRequest(ping));
      const forged = yield* post(webRequest(ping, "00".repeat(64)));
      const body = yield* Effect.promise(() => answered.json());

      expect(answered.status).toBe(200);
      expect(body).toStrictEqual({ type: 1 });
      expect(forged.status).toBe(401);
    }).pipe(Effect.scoped, Effect.provide(InteractionsApiTestLayer)),
  );

  it.live("defers a command, then edits the original response in the background", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const post = yield* makeDiscordClient;
      const { ada, guild, channels } = yield* seedDiscordGuild;
      const invite = yield* seedSlackInvite;

      yield* connectDiscordChannel({
        connectionId: invite.connectionId,
        inviteToken: invite.token,
        installerId: ada.id,
        guildId: guild.id,
        channelId: channels.launch.id,
      });

      const command = yield* emulator.interaction({
        kind: "command",
        as: ada.id,
        channelId: channels.news.id,
        name: "reintersect",
        options: [{ name: "help", type: 1 }],
      });
      const answered = yield* post(webRequest(command));
      const body = yield* Effect.promise(() => answered.json());
      const edits = yield* emulator.interactionResponses.pipe(
        Effect.map(Array.filter(({ kind, token }) => kind === "edit" && token === command.token)),
        Effect.filterOrFail(Array.isNonEmptyReadonlyArray, () => "not answered yet"),
        Effect.retry({ schedule: Schedule.spaced("20 millis"), times: 100 }),
      );

      expect(answered.status).toBe(200);
      expect(body).toStrictEqual({ type: 5, data: { flags: 64 } });
      expect(edits).toMatchObject([
        { body: { content: expect.stringContaining(m.connect_chat_not_connected()) } },
      ]);
    }).pipe(Effect.scoped, Effect.provide(InteractionsApiTestLayer)),
  );
});
