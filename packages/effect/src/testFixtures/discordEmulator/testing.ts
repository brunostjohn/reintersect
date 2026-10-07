import type { RawFile, RouteLike } from "@discordjs/rest";
import {
  DiscordAPIError,
  HTTPError,
  makeURLSearchParams,
  RateLimitError,
  REST,
} from "@discordjs/rest";
import { APIVersion } from "discord-api-types/v10";
import { Effect, Match, Schema } from "effect";
import { DISCORD_EMULATOR_CONNECT_APP } from "#testFixtures/discordEmulator/apps";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";

const BOT_AUTHORIZATION = `Bot ${DISCORD_EMULATOR_CONNECT_APP.botToken}`;

type RestMethod = "get" | "post" | "put" | "patch" | "delete";

export interface EmulatedCall {
  readonly route: RouteLike;
  readonly body?: unknown;
  readonly query?: Readonly<Record<string, string | number | boolean>>;
  readonly files?: ReadonlyArray<RawFile>;
  readonly authorization?: string;
  readonly form?: Readonly<Record<string, string>>;
}

export class DiscordEmulatorRefusal extends Schema.TaggedError<DiscordEmulatorRefusal>()(
  "DiscordEmulatorRefusal",
  { status: Schema.Number, code: Schema.Union(Schema.Number, Schema.String) },
) {}

const toRefusal = (cause: unknown) =>
  Match.value(cause).pipe(
    Match.when(
      Match.instanceOf(DiscordAPIError),
      ({ status, code }) => new DiscordEmulatorRefusal({ status, code }),
    ),
    Match.when(
      Match.instanceOf(HTTPError),
      ({ status }) => new DiscordEmulatorRefusal({ status, code: 0 }),
    ),
    Match.when(
      Match.instanceOf(RateLimitError),
      () => new DiscordEmulatorRefusal({ status: 429, code: 0 }),
    ),
    Match.orElse((other) => new DiscordEmulatorRefusal({ status: 0, code: String(other) })),
  );

export const emulatedRest = Effect.gen(function* () {
  const { transport } = yield* DiscordEmulator;

  const rest = yield* Effect.acquireRelease(
    Effect.sync(
      () =>
        new REST({
          version: APIVersion,
          retries: 0,
          rejectOnRateLimit: () => true,
          makeRequest: transport.makeRequest,
        }),
    ),
    (client) =>
      Effect.sync(() => {
        client.clearHashSweeper();
        client.clearHandlerSweeper();
      }),
  );

  const send =
    (method: RestMethod) =>
    ({ route, body, query, files, form, authorization = BOT_AUTHORIZATION }: EmulatedCall) =>
      Effect.tryPromise({
        try: () =>
          rest[method](route, {
            auth: false,
            headers: authorization === "" ? {} : { Authorization: authorization },
            query: makeURLSearchParams(query),
            files: files === undefined ? undefined : [...files],
            ...(form === undefined
              ? { body }
              : { body: new URLSearchParams(form), passThroughBody: true }),
          }),
        catch: toRefusal,
      });

  return {
    get: send("get"),
    post: send("post"),
    put: send("put"),
    patch: send("patch"),
    delete: send("delete"),
  };
});
