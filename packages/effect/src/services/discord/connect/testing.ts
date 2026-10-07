import type { RESTOptions, ResponseLike } from "@discordjs/rest";
import { ConfigProvider, Effect, Layer } from "effect";
import { DiscordTransport } from "#services/discord/transport";
import { DiscordConnect } from "./service";

export const CONNECT_API = "https://discord.com/api/v10";

export const CONNECT_CONFIG: ReadonlyArray<readonly [string, string]> = [
  ["DISCORD_CONNECT_CLIENT_ID", "app-1"],
  ["DISCORD_CONNECT_CLIENT_SECRET", "connect-secret"],
  ["DISCORD_CONNECT_BOT_TOKEN", "connect-bot-token"],
  ["DISCORD_CONNECT_PUBLIC_KEY", "ab".repeat(32)],
];

export interface SentDiscordRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: unknown;
  readonly body: unknown;
}

type Reply = () => ResponseLike | Promise<ResponseLike>;

export const reply = (status: number, body?: unknown, headers: Record<string, string> = {}) => {
  const response = new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
  });

  return {
    body: null,
    bodyUsed: false,
    headers: response.headers,
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    arrayBuffer: () => response.arrayBuffer(),
    json: () => response.json(),
    text: () => response.text(),
  } satisfies ResponseLike;
};

export const json = (body: unknown) => () => reply(200, body);

export const noContent = () => reply(204);

export const stubDiscord = (replies: ReadonlyArray<Reply>) => {
  const sent: Array<SentDiscordRequest> = [];
  const queue = [...replies];
  const makeRequest: RESTOptions["makeRequest"] = (url, init) => {
    sent.push({ url, method: init.method ?? "GET", headers: init.headers, body: init.body });
    const next = queue.shift();

    return next === undefined
      ? Promise.reject(new Error("No stubbed Discord response left"))
      : Promise.resolve(next());
  };

  return { sent, makeRequest };
};

export const withDiscordConnect =
  (
    { makeRequest }: Pick<ReturnType<typeof stubDiscord>, "makeRequest">,
    config: ReadonlyArray<readonly [string, string]> = CONNECT_CONFIG,
  ) =>
  <A, E>(effect: Effect.Effect<A, E, DiscordConnect>) =>
    effect.pipe(
      Effect.provide(
        DiscordConnect.DefaultWithoutDependencies.pipe(
          Layer.provide(Layer.succeed(DiscordTransport, DiscordTransport.make({ makeRequest }))),
        ),
      ),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map(config))),
    );

export const sentCalls = (sent: ReadonlyArray<SentDiscordRequest>) =>
  sent.map(({ method, url }) => `${method} ${url}`);

export const sentJson = (request: SentDiscordRequest | undefined): unknown =>
  JSON.parse(String(request?.body));
